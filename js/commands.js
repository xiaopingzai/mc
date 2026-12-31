'use strict';
// ---------------------------------------------------------------------------
// Commands: the chat box's suggestions, modelled on vanilla's CommandSuggestions
// (Brigadier's parsed command tree, suggestions above the input, Tab to take/cycle,
// ghost suffix, Up/Down and mouse selection, wheel scrolling, usage line) and the
// /help menu. Single player runs them itself (cmdrun.js); on a server they are the
// server's, in vanilla's syntax.
// ---------------------------------------------------------------------------
const CMD_ITEMS = () => Object.keys(ITEM_KEY);
const CMD_MOBS = () => [...Object.keys(MOB_TYPES), 'ender_dragon', 'tnt'];
const CMD_STRUCTS = ['abandoned_camp', 'ancient_city', 'bastion_remnant', 'buried_treasure', 'desert_pyramid', 'end_city', 'fortress', 'igloo',
  'jungle_pyramid', 'mansion', 'mineshaft', 'mineshaft_mesa', 'monument', 'nether_fossil', 'ocean_ruin_cold', 'ocean_ruin_warm', 'pillager_outpost',
  'ruined_portal', 'ruined_portal_desert', 'ruined_portal_jungle', 'ruined_portal_mountain', 'ruined_portal_nether', 'ruined_portal_ocean', 'ruined_portal_swamp',
  'shipwreck', 'shipwreck_beached', 'stronghold', 'swamp_hut', 'trail_ruins', 'trial_chambers',
  'village_desert', 'village_plains', 'village_savanna', 'village_snowy', 'village_taiga'];
const CMD_PLAYERS = (g) => ['@s', '@p', '@a', ...(g && g.net ? [...g.net.players.values()].filter(Boolean).map((p) => p.name || p) : [])];
const CMD_DIMS = ['overworld', 'the_nether', 'the_end'];
const CMD_ALL_DIMS = () => CMD_DIMS.concat(typeof DataPacks !== 'undefined' && DataPacks.dimensions ? Object.keys(DataPacks.dimensions) : []);
const CMD_TEMPLATE_IDS = [
  "abandoned_camp/camp/bamboo_jungle/campsite_bamboo_jungle_1","abandoned_camp/camp/bamboo_jungle/campsite_bamboo_jungle_2","abandoned_camp/camp/bamboo_jungle/campsite_bamboo_jungle_3","abandoned_camp/camp/bamboo_jungle/campsite_bamboo_jungle_4","abandoned_camp/camp/birch_forest/campsite_birch_forest_1","abandoned_camp/camp/birch_forest/campsite_birch_forest_2","abandoned_camp/camp/birch_forest/campsite_birch_forest_3","abandoned_camp/camp/birch_forest/campsite_birch_forest_4","abandoned_camp/camp/cherry_grove/campsite_cherry_grove_1","abandoned_camp/camp/cherry_grove/campsite_cherry_grove_2","abandoned_camp/camp/cherry_grove/campsite_cherry_grove_3","abandoned_camp/camp/cherry_grove/campsite_cherry_grove_4",
  "abandoned_camp/camp/dappled_forest/campsite_dappled_forest_1","abandoned_camp/camp/dappled_forest/campsite_dappled_forest_2","abandoned_camp/camp/dappled_forest/campsite_dappled_forest_3","abandoned_camp/camp/dappled_forest/campsite_dappled_forest_4","abandoned_camp/camp/default/campsite_default_barrel_1","abandoned_camp/camp/default/campsite_default_barrel_10","abandoned_camp/camp/default/campsite_default_barrel_11","abandoned_camp/camp/default/campsite_default_barrel_12","abandoned_camp/camp/default/campsite_default_barrel_13","abandoned_camp/camp/default/campsite_default_barrel_14","abandoned_camp/camp/default/campsite_default_barrel_15","abandoned_camp/camp/default/campsite_default_barrel_2",
  "abandoned_camp/camp/default/campsite_default_barrel_3","abandoned_camp/camp/default/campsite_default_barrel_4","abandoned_camp/camp/default/campsite_default_barrel_5","abandoned_camp/camp/default/campsite_default_barrel_6","abandoned_camp/camp/default/campsite_default_barrel_7","abandoned_camp/camp/default/campsite_default_barrel_8","abandoned_camp/camp/default/campsite_default_barrel_9","abandoned_camp/camp/default/campsite_default_chest_1","abandoned_camp/camp/default/campsite_default_chest_10","abandoned_camp/camp/default/campsite_default_chest_11","abandoned_camp/camp/default/campsite_default_chest_12","abandoned_camp/camp/default/campsite_default_chest_13",
  "abandoned_camp/camp/default/campsite_default_chest_14","abandoned_camp/camp/default/campsite_default_chest_15","abandoned_camp/camp/default/campsite_default_chest_2","abandoned_camp/camp/default/campsite_default_chest_3","abandoned_camp/camp/default/campsite_default_chest_4","abandoned_camp/camp/default/campsite_default_chest_5","abandoned_camp/camp/default/campsite_default_chest_6","abandoned_camp/camp/default/campsite_default_chest_7","abandoned_camp/camp/default/campsite_default_chest_8","abandoned_camp/camp/default/campsite_default_chest_9","abandoned_camp/camp/default/campsite_default_special_1","abandoned_camp/camp/default/campsite_default_special_10",
  "abandoned_camp/camp/default/campsite_default_special_11","abandoned_camp/camp/default/campsite_default_special_12","abandoned_camp/camp/default/campsite_default_special_13","abandoned_camp/camp/default/campsite_default_special_14","abandoned_camp/camp/default/campsite_default_special_15","abandoned_camp/camp/default/campsite_default_special_2","abandoned_camp/camp/default/campsite_default_special_3","abandoned_camp/camp/default/campsite_default_special_4","abandoned_camp/camp/default/campsite_default_special_5","abandoned_camp/camp/default/campsite_default_special_6","abandoned_camp/camp/default/campsite_default_special_7","abandoned_camp/camp/default/campsite_default_special_8",
  "abandoned_camp/camp/default/campsite_default_special_9","abandoned_camp/camp/flower_forest/campsite_flower_forest_1","abandoned_camp/camp/flower_forest/campsite_flower_forest_2","abandoned_camp/camp/flower_forest/campsite_flower_forest_3","abandoned_camp/camp/flower_forest/campsite_flower_forest_4","abandoned_camp/camp/forest/campsite_forest_1","abandoned_camp/camp/forest/campsite_forest_2","abandoned_camp/camp/forest/campsite_forest_3","abandoned_camp/camp/forest/campsite_forest_4","abandoned_camp/camp/meadow/campsite_meadow_1","abandoned_camp/camp/meadow/campsite_meadow_2","abandoned_camp/camp/meadow/campsite_meadow_3",
  "abandoned_camp/camp/meadow/campsite_meadow_4","abandoned_camp/camp/old_growth_birch_forest/campsite_old_growth_birch_forest_1","abandoned_camp/camp/old_growth_birch_forest/campsite_old_growth_birch_forest_2","abandoned_camp/camp/old_growth_birch_forest/campsite_old_growth_birch_forest_3","abandoned_camp/camp/old_growth_birch_forest/campsite_old_growth_birch_forest_4","abandoned_camp/camp/old_growth_pine_taiga/campsite_old_growth_pine_taiga_1","abandoned_camp/camp/old_growth_pine_taiga/campsite_old_growth_pine_taiga_2","abandoned_camp/camp/old_growth_pine_taiga/campsite_old_growth_pine_taiga_3","abandoned_camp/camp/old_growth_pine_taiga/campsite_old_growth_pine_taiga_4","abandoned_camp/camp/old_growth_spruce_taiga/campsite_old_growth_spruce_taiga_1","abandoned_camp/camp/old_growth_spruce_taiga/campsite_old_growth_spruce_taiga_2","abandoned_camp/camp/old_growth_spruce_taiga/campsite_old_growth_spruce_taiga_3",
  "abandoned_camp/camp/old_growth_spruce_taiga/campsite_old_growth_spruce_taiga_4","abandoned_camp/camp/pale_garden/campsite_pale_garden_1","abandoned_camp/camp/pale_garden/campsite_pale_garden_2","abandoned_camp/camp/pale_garden/campsite_pale_garden_3","abandoned_camp/camp/pale_garden/campsite_pale_garden_4","abandoned_camp/camp/savanna/campsite_savanna_1","abandoned_camp/camp/savanna/campsite_savanna_2","abandoned_camp/camp/savanna/campsite_savanna_3","abandoned_camp/camp/savanna/campsite_savanna_4","abandoned_camp/camp/snowy_taiga/campsite_snowy_taiga_1","abandoned_camp/camp/snowy_taiga/campsite_snowy_taiga_2","abandoned_camp/camp/snowy_taiga/campsite_snowy_taiga_3",
  "abandoned_camp/camp/snowy_taiga/campsite_snowy_taiga_4","abandoned_camp/camp/sparse_jungle/campsite_sparse_jungle_1","abandoned_camp/camp/sparse_jungle/campsite_sparse_jungle_2","abandoned_camp/camp/sparse_jungle/campsite_sparse_jungle_3","abandoned_camp/camp/sparse_jungle/campsite_sparse_jungle_4","abandoned_camp/camp/swamp/campsite_swamp_1","abandoned_camp/camp/swamp/campsite_swamp_2","abandoned_camp/camp/swamp/campsite_swamp_3","abandoned_camp/camp/swamp/campsite_swamp_4","abandoned_camp/camp/taiga/campsite_taiga_1","abandoned_camp/camp/taiga/campsite_taiga_2","abandoned_camp/camp/taiga/campsite_taiga_3",
  "abandoned_camp/camp/taiga/campsite_taiga_4","abandoned_camp/camp/windswept_forest/campsite_windswept_forest_1","abandoned_camp/camp/windswept_forest/campsite_windswept_forest_2","abandoned_camp/camp/windswept_forest/campsite_windswept_forest_3","abandoned_camp/camp/windswept_forest/campsite_windswept_forest_4","abandoned_camp/camp/wooded_badlands/campsite_wooded_badlands_1","abandoned_camp/camp/wooded_badlands/campsite_wooded_badlands_2","abandoned_camp/camp/wooded_badlands/campsite_wooded_badlands_3","abandoned_camp/camp/wooded_badlands/campsite_wooded_badlands_4","abandoned_camp/tent/bamboo_jungle/tent_bamboo_jungle_1","abandoned_camp/tent/bamboo_jungle/tent_bamboo_jungle_10","abandoned_camp/tent/bamboo_jungle/tent_bamboo_jungle_2",
  "abandoned_camp/tent/bamboo_jungle/tent_bamboo_jungle_3","abandoned_camp/tent/bamboo_jungle/tent_bamboo_jungle_4","abandoned_camp/tent/bamboo_jungle/tent_bamboo_jungle_5","abandoned_camp/tent/bamboo_jungle/tent_bamboo_jungle_6","abandoned_camp/tent/bamboo_jungle/tent_bamboo_jungle_7","abandoned_camp/tent/bamboo_jungle/tent_bamboo_jungle_8","abandoned_camp/tent/bamboo_jungle/tent_bamboo_jungle_9","abandoned_camp/tent/birch_forest/tent_birch_forest_1","abandoned_camp/tent/birch_forest/tent_birch_forest_10","abandoned_camp/tent/birch_forest/tent_birch_forest_2","abandoned_camp/tent/birch_forest/tent_birch_forest_3","abandoned_camp/tent/birch_forest/tent_birch_forest_4",
  "abandoned_camp/tent/birch_forest/tent_birch_forest_5","abandoned_camp/tent/birch_forest/tent_birch_forest_6","abandoned_camp/tent/birch_forest/tent_birch_forest_7","abandoned_camp/tent/birch_forest/tent_birch_forest_8","abandoned_camp/tent/birch_forest/tent_birch_forest_9","abandoned_camp/tent/cherry_grove/tent_cherry_grove_1","abandoned_camp/tent/cherry_grove/tent_cherry_grove_10","abandoned_camp/tent/cherry_grove/tent_cherry_grove_2","abandoned_camp/tent/cherry_grove/tent_cherry_grove_3","abandoned_camp/tent/cherry_grove/tent_cherry_grove_4","abandoned_camp/tent/cherry_grove/tent_cherry_grove_5","abandoned_camp/tent/cherry_grove/tent_cherry_grove_6",
  "abandoned_camp/tent/cherry_grove/tent_cherry_grove_7","abandoned_camp/tent/cherry_grove/tent_cherry_grove_8","abandoned_camp/tent/cherry_grove/tent_cherry_grove_9","abandoned_camp/tent/dappled_forest/tent_dappled_forest_1","abandoned_camp/tent/dappled_forest/tent_dappled_forest_10","abandoned_camp/tent/dappled_forest/tent_dappled_forest_2","abandoned_camp/tent/dappled_forest/tent_dappled_forest_3","abandoned_camp/tent/dappled_forest/tent_dappled_forest_4","abandoned_camp/tent/dappled_forest/tent_dappled_forest_5","abandoned_camp/tent/dappled_forest/tent_dappled_forest_6","abandoned_camp/tent/dappled_forest/tent_dappled_forest_7","abandoned_camp/tent/dappled_forest/tent_dappled_forest_8",
  "abandoned_camp/tent/dappled_forest/tent_dappled_forest_9","abandoned_camp/tent/flower_forest/tent_flower_forest_1","abandoned_camp/tent/flower_forest/tent_flower_forest_10","abandoned_camp/tent/flower_forest/tent_flower_forest_2","abandoned_camp/tent/flower_forest/tent_flower_forest_3","abandoned_camp/tent/flower_forest/tent_flower_forest_4","abandoned_camp/tent/flower_forest/tent_flower_forest_5","abandoned_camp/tent/flower_forest/tent_flower_forest_6","abandoned_camp/tent/flower_forest/tent_flower_forest_7","abandoned_camp/tent/flower_forest/tent_flower_forest_8","abandoned_camp/tent/flower_forest/tent_flower_forest_9","abandoned_camp/tent/forest/tent_forest_1",
  "abandoned_camp/tent/forest/tent_forest_10","abandoned_camp/tent/forest/tent_forest_2","abandoned_camp/tent/forest/tent_forest_3","abandoned_camp/tent/forest/tent_forest_4","abandoned_camp/tent/forest/tent_forest_5","abandoned_camp/tent/forest/tent_forest_6","abandoned_camp/tent/forest/tent_forest_7","abandoned_camp/tent/forest/tent_forest_8","abandoned_camp/tent/forest/tent_forest_9","abandoned_camp/tent/meadow/tent_meadow_1","abandoned_camp/tent/meadow/tent_meadow_10","abandoned_camp/tent/meadow/tent_meadow_2",
  "abandoned_camp/tent/meadow/tent_meadow_3","abandoned_camp/tent/meadow/tent_meadow_4","abandoned_camp/tent/meadow/tent_meadow_5","abandoned_camp/tent/meadow/tent_meadow_6","abandoned_camp/tent/meadow/tent_meadow_7","abandoned_camp/tent/meadow/tent_meadow_8","abandoned_camp/tent/meadow/tent_meadow_9","abandoned_camp/tent/old_growth_birch_forest/tent_old_growth_birch_forest_1","abandoned_camp/tent/old_growth_birch_forest/tent_old_growth_birch_forest_10","abandoned_camp/tent/old_growth_birch_forest/tent_old_growth_birch_forest_2","abandoned_camp/tent/old_growth_birch_forest/tent_old_growth_birch_forest_3","abandoned_camp/tent/old_growth_birch_forest/tent_old_growth_birch_forest_4",
  "abandoned_camp/tent/old_growth_birch_forest/tent_old_growth_birch_forest_5","abandoned_camp/tent/old_growth_birch_forest/tent_old_growth_birch_forest_6","abandoned_camp/tent/old_growth_birch_forest/tent_old_growth_birch_forest_7","abandoned_camp/tent/old_growth_birch_forest/tent_old_growth_birch_forest_8","abandoned_camp/tent/old_growth_birch_forest/tent_old_growth_birch_forest_9","abandoned_camp/tent/old_growth_pine_taiga/tent_old_growth_pine_taiga_1","abandoned_camp/tent/old_growth_pine_taiga/tent_old_growth_pine_taiga_10","abandoned_camp/tent/old_growth_pine_taiga/tent_old_growth_pine_taiga_2","abandoned_camp/tent/old_growth_pine_taiga/tent_old_growth_pine_taiga_3","abandoned_camp/tent/old_growth_pine_taiga/tent_old_growth_pine_taiga_4","abandoned_camp/tent/old_growth_pine_taiga/tent_old_growth_pine_taiga_5","abandoned_camp/tent/old_growth_pine_taiga/tent_old_growth_pine_taiga_6",
  "abandoned_camp/tent/old_growth_pine_taiga/tent_old_growth_pine_taiga_7","abandoned_camp/tent/old_growth_pine_taiga/tent_old_growth_pine_taiga_8","abandoned_camp/tent/old_growth_pine_taiga/tent_old_growth_pine_taiga_9","abandoned_camp/tent/old_growth_spruce_taiga/tent_old_growth_spruce_taiga_1","abandoned_camp/tent/old_growth_spruce_taiga/tent_old_growth_spruce_taiga_10","abandoned_camp/tent/old_growth_spruce_taiga/tent_old_growth_spruce_taiga_2","abandoned_camp/tent/old_growth_spruce_taiga/tent_old_growth_spruce_taiga_3","abandoned_camp/tent/old_growth_spruce_taiga/tent_old_growth_spruce_taiga_4","abandoned_camp/tent/old_growth_spruce_taiga/tent_old_growth_spruce_taiga_5","abandoned_camp/tent/old_growth_spruce_taiga/tent_old_growth_spruce_taiga_6","abandoned_camp/tent/old_growth_spruce_taiga/tent_old_growth_spruce_taiga_7","abandoned_camp/tent/old_growth_spruce_taiga/tent_old_growth_spruce_taiga_8",
  "abandoned_camp/tent/old_growth_spruce_taiga/tent_old_growth_spruce_taiga_9","abandoned_camp/tent/pale_garden/tent_pale_garden_1","abandoned_camp/tent/pale_garden/tent_pale_garden_10","abandoned_camp/tent/pale_garden/tent_pale_garden_2","abandoned_camp/tent/pale_garden/tent_pale_garden_3","abandoned_camp/tent/pale_garden/tent_pale_garden_4","abandoned_camp/tent/pale_garden/tent_pale_garden_5","abandoned_camp/tent/pale_garden/tent_pale_garden_6","abandoned_camp/tent/pale_garden/tent_pale_garden_7","abandoned_camp/tent/pale_garden/tent_pale_garden_8","abandoned_camp/tent/pale_garden/tent_pale_garden_9","abandoned_camp/tent/savanna/tent_savanna_1",
  "abandoned_camp/tent/savanna/tent_savanna_10","abandoned_camp/tent/savanna/tent_savanna_2","abandoned_camp/tent/savanna/tent_savanna_3","abandoned_camp/tent/savanna/tent_savanna_4","abandoned_camp/tent/savanna/tent_savanna_5","abandoned_camp/tent/savanna/tent_savanna_6","abandoned_camp/tent/savanna/tent_savanna_7","abandoned_camp/tent/savanna/tent_savanna_8","abandoned_camp/tent/savanna/tent_savanna_9","abandoned_camp/tent/snowy_taiga/tent_snowy_taiga_1","abandoned_camp/tent/snowy_taiga/tent_snowy_taiga_10","abandoned_camp/tent/snowy_taiga/tent_snowy_taiga_2",
  "abandoned_camp/tent/snowy_taiga/tent_snowy_taiga_3","abandoned_camp/tent/snowy_taiga/tent_snowy_taiga_4","abandoned_camp/tent/snowy_taiga/tent_snowy_taiga_5","abandoned_camp/tent/snowy_taiga/tent_snowy_taiga_6","abandoned_camp/tent/snowy_taiga/tent_snowy_taiga_7","abandoned_camp/tent/snowy_taiga/tent_snowy_taiga_8","abandoned_camp/tent/snowy_taiga/tent_snowy_taiga_9","abandoned_camp/tent/sparse_jungle/tent_sparse_jungle_1","abandoned_camp/tent/sparse_jungle/tent_sparse_jungle_10","abandoned_camp/tent/sparse_jungle/tent_sparse_jungle_2","abandoned_camp/tent/sparse_jungle/tent_sparse_jungle_3","abandoned_camp/tent/sparse_jungle/tent_sparse_jungle_4",
  "abandoned_camp/tent/sparse_jungle/tent_sparse_jungle_5","abandoned_camp/tent/sparse_jungle/tent_sparse_jungle_6","abandoned_camp/tent/sparse_jungle/tent_sparse_jungle_7","abandoned_camp/tent/sparse_jungle/tent_sparse_jungle_8","abandoned_camp/tent/sparse_jungle/tent_sparse_jungle_9","abandoned_camp/tent/swamp/tent_swamp_1","abandoned_camp/tent/swamp/tent_swamp_10","abandoned_camp/tent/swamp/tent_swamp_2","abandoned_camp/tent/swamp/tent_swamp_3","abandoned_camp/tent/swamp/tent_swamp_4","abandoned_camp/tent/swamp/tent_swamp_5","abandoned_camp/tent/swamp/tent_swamp_6",
  "abandoned_camp/tent/swamp/tent_swamp_7","abandoned_camp/tent/swamp/tent_swamp_8","abandoned_camp/tent/swamp/tent_swamp_9","abandoned_camp/tent/taiga/tent_taiga_1","abandoned_camp/tent/taiga/tent_taiga_10","abandoned_camp/tent/taiga/tent_taiga_2","abandoned_camp/tent/taiga/tent_taiga_3","abandoned_camp/tent/taiga/tent_taiga_4","abandoned_camp/tent/taiga/tent_taiga_5","abandoned_camp/tent/taiga/tent_taiga_6","abandoned_camp/tent/taiga/tent_taiga_7","abandoned_camp/tent/taiga/tent_taiga_8",
  "abandoned_camp/tent/taiga/tent_taiga_9","abandoned_camp/tent/windswept_forest/tent_windswept_forest_1","abandoned_camp/tent/windswept_forest/tent_windswept_forest_10","abandoned_camp/tent/windswept_forest/tent_windswept_forest_2","abandoned_camp/tent/windswept_forest/tent_windswept_forest_3","abandoned_camp/tent/windswept_forest/tent_windswept_forest_4","abandoned_camp/tent/windswept_forest/tent_windswept_forest_5","abandoned_camp/tent/windswept_forest/tent_windswept_forest_6","abandoned_camp/tent/windswept_forest/tent_windswept_forest_7","abandoned_camp/tent/windswept_forest/tent_windswept_forest_8","abandoned_camp/tent/windswept_forest/tent_windswept_forest_9","abandoned_camp/tent/wooded_badlands/tent_wooded_badlands_1",
  "abandoned_camp/tent/wooded_badlands/tent_wooded_badlands_10","abandoned_camp/tent/wooded_badlands/tent_wooded_badlands_2","abandoned_camp/tent/wooded_badlands/tent_wooded_badlands_3","abandoned_camp/tent/wooded_badlands/tent_wooded_badlands_4","abandoned_camp/tent/wooded_badlands/tent_wooded_badlands_5","abandoned_camp/tent/wooded_badlands/tent_wooded_badlands_6","abandoned_camp/tent/wooded_badlands/tent_wooded_badlands_7","abandoned_camp/tent/wooded_badlands/tent_wooded_badlands_8","abandoned_camp/tent/wooded_badlands/tent_wooded_badlands_9","ancient_city/city/entrance/entrance_connector","ancient_city/city/entrance/entrance_path_1","ancient_city/city/entrance/entrance_path_2",
  "ancient_city/city/entrance/entrance_path_3","ancient_city/city/entrance/entrance_path_4","ancient_city/city/entrance/entrance_path_5","ancient_city/city_center/city_center_1","ancient_city/city_center/city_center_2","ancient_city/city_center/city_center_3","ancient_city/city_center/walls/bottom_1","ancient_city/city_center/walls/bottom_2","ancient_city/city_center/walls/bottom_left_corner","ancient_city/city_center/walls/bottom_right_corner","ancient_city/city_center/walls/bottom_right_corner_1","ancient_city/city_center/walls/bottom_right_corner_2",
  "ancient_city/city_center/walls/left","ancient_city/city_center/walls/right","ancient_city/city_center/walls/top","ancient_city/city_center/walls/top_left_corner","ancient_city/city_center/walls/top_right_corner","ancient_city/structures/barracks","ancient_city/structures/camp_1","ancient_city/structures/camp_2","ancient_city/structures/camp_3","ancient_city/structures/chamber_1","ancient_city/structures/chamber_2","ancient_city/structures/chamber_3",
  "ancient_city/structures/ice_box_1","ancient_city/structures/large_pillar_1","ancient_city/structures/large_ruin_1","ancient_city/structures/medium_pillar_1","ancient_city/structures/medium_ruin_1","ancient_city/structures/medium_ruin_2","ancient_city/structures/sauna_1","ancient_city/structures/small_ruin_1","ancient_city/structures/small_ruin_2","ancient_city/structures/small_statue","ancient_city/structures/tall_ruin_1","ancient_city/structures/tall_ruin_2",
  "ancient_city/structures/tall_ruin_3","ancient_city/structures/tall_ruin_4","ancient_city/walls/intact_corner_wall_1","ancient_city/walls/intact_horizontal_wall_1","ancient_city/walls/intact_horizontal_wall_2","ancient_city/walls/intact_horizontal_wall_bridge","ancient_city/walls/intact_horizontal_wall_passage_1","ancient_city/walls/intact_horizontal_wall_stairs_1","ancient_city/walls/intact_horizontal_wall_stairs_2","ancient_city/walls/intact_horizontal_wall_stairs_3","ancient_city/walls/intact_horizontal_wall_stairs_4","ancient_city/walls/intact_intersection_wall_1",
  "ancient_city/walls/intact_lshape_wall_1","ancient_city/walls/ruined_corner_wall_1","ancient_city/walls/ruined_corner_wall_2","ancient_city/walls/ruined_horizontal_wall_stairs_1","ancient_city/walls/ruined_horizontal_wall_stairs_2","ancient_city/walls/ruined_horizontal_wall_stairs_3","ancient_city/walls/ruined_horizontal_wall_stairs_4","bastion/blocks/air","bastion/blocks/gold","bastion/bridge/bridge_pieces/bridge","bastion/bridge/connectors/back_bridge_bottom","bastion/bridge/connectors/back_bridge_top",
  "bastion/bridge/legs/leg_0","bastion/bridge/legs/leg_1","bastion/bridge/rampart_plates/plate_0","bastion/bridge/ramparts/rampart_0","bastion/bridge/ramparts/rampart_1","bastion/bridge/starting_pieces/entrance","bastion/bridge/starting_pieces/entrance_base","bastion/bridge/starting_pieces/entrance_face","bastion/bridge/walls/wall_base_0","bastion/bridge/walls/wall_base_1","bastion/hoglin_stable/air_base","bastion/hoglin_stable/connectors/end_post_connector",
  "bastion/hoglin_stable/large_stables/inner_0","bastion/hoglin_stable/large_stables/inner_1","bastion/hoglin_stable/large_stables/inner_2","bastion/hoglin_stable/large_stables/inner_3","bastion/hoglin_stable/large_stables/inner_4","bastion/hoglin_stable/large_stables/outer_0","bastion/hoglin_stable/large_stables/outer_1","bastion/hoglin_stable/large_stables/outer_2","bastion/hoglin_stable/large_stables/outer_3","bastion/hoglin_stable/large_stables/outer_4","bastion/hoglin_stable/posts/end_post","bastion/hoglin_stable/posts/stair_post",
  "bastion/hoglin_stable/rampart_plates/rampart_plate_1","bastion/hoglin_stable/ramparts/ramparts_1","bastion/hoglin_stable/ramparts/ramparts_2","bastion/hoglin_stable/ramparts/ramparts_3","bastion/hoglin_stable/small_stables/inner_0","bastion/hoglin_stable/small_stables/inner_1","bastion/hoglin_stable/small_stables/inner_2","bastion/hoglin_stable/small_stables/inner_3","bastion/hoglin_stable/small_stables/outer_0","bastion/hoglin_stable/small_stables/outer_1","bastion/hoglin_stable/small_stables/outer_2","bastion/hoglin_stable/small_stables/outer_3",
  "bastion/hoglin_stable/stairs/stairs_1_0","bastion/hoglin_stable/stairs/stairs_1_1","bastion/hoglin_stable/stairs/stairs_1_2","bastion/hoglin_stable/stairs/stairs_1_3","bastion/hoglin_stable/stairs/stairs_1_4","bastion/hoglin_stable/stairs/stairs_2_0","bastion/hoglin_stable/stairs/stairs_2_1","bastion/hoglin_stable/stairs/stairs_2_2","bastion/hoglin_stable/stairs/stairs_2_3","bastion/hoglin_stable/stairs/stairs_2_4","bastion/hoglin_stable/stairs/stairs_3_0","bastion/hoglin_stable/stairs/stairs_3_1",
  "bastion/hoglin_stable/stairs/stairs_3_2","bastion/hoglin_stable/stairs/stairs_3_3","bastion/hoglin_stable/stairs/stairs_3_4","bastion/hoglin_stable/starting_pieces/stairs_0_mirrored","bastion/hoglin_stable/starting_pieces/stairs_1_mirrored","bastion/hoglin_stable/starting_pieces/stairs_2_mirrored","bastion/hoglin_stable/starting_pieces/stairs_3_mirrored","bastion/hoglin_stable/starting_pieces/stairs_4_mirrored","bastion/hoglin_stable/starting_pieces/starting_stairs_0","bastion/hoglin_stable/starting_pieces/starting_stairs_1","bastion/hoglin_stable/starting_pieces/starting_stairs_2","bastion/hoglin_stable/starting_pieces/starting_stairs_3",
  "bastion/hoglin_stable/starting_pieces/starting_stairs_4","bastion/hoglin_stable/walls/side_wall_0","bastion/hoglin_stable/walls/side_wall_1","bastion/hoglin_stable/walls/wall_base","bastion/mobs/crossbow_piglin","bastion/mobs/empty","bastion/mobs/hoglin","bastion/mobs/melee_piglin","bastion/mobs/melee_piglin_always","bastion/mobs/sword_piglin","bastion/treasure/bases/centers/center_0","bastion/treasure/bases/centers/center_1",
  "bastion/treasure/bases/centers/center_2","bastion/treasure/bases/centers/center_3","bastion/treasure/bases/lava_basin","bastion/treasure/big_air_full","bastion/treasure/brains/center_brain","bastion/treasure/connectors/center_to_wall_middle","bastion/treasure/connectors/center_to_wall_top","bastion/treasure/connectors/center_to_wall_top_entrance","bastion/treasure/corners/bottom/corner_0","bastion/treasure/corners/bottom/corner_1","bastion/treasure/corners/edges/bottom","bastion/treasure/corners/edges/middle",
  "bastion/treasure/corners/edges/top","bastion/treasure/corners/middle/corner_0","bastion/treasure/corners/middle/corner_1","bastion/treasure/corners/top/corner_0","bastion/treasure/corners/top/corner_1","bastion/treasure/entrances/entrance_0","bastion/treasure/extensions/empty","bastion/treasure/extensions/fire_room","bastion/treasure/extensions/house_0","bastion/treasure/extensions/house_1","bastion/treasure/extensions/large_bridge_0","bastion/treasure/extensions/large_bridge_1",
  "bastion/treasure/extensions/large_bridge_2","bastion/treasure/extensions/large_bridge_3","bastion/treasure/extensions/roofed_bridge","bastion/treasure/extensions/small_bridge_0","bastion/treasure/extensions/small_bridge_1","bastion/treasure/extensions/small_bridge_2","bastion/treasure/extensions/small_bridge_3","bastion/treasure/ramparts/bottom_wall_0","bastion/treasure/ramparts/lava_basin_main","bastion/treasure/ramparts/lava_basin_side","bastion/treasure/ramparts/mid_wall_main","bastion/treasure/ramparts/mid_wall_side",
  "bastion/treasure/ramparts/top_wall","bastion/treasure/roofs/center_roof","bastion/treasure/roofs/corner_roof","bastion/treasure/roofs/wall_roof","bastion/treasure/stairs/lower_stairs","bastion/treasure/walls/bottom/wall_0","bastion/treasure/walls/bottom/wall_1","bastion/treasure/walls/bottom/wall_2","bastion/treasure/walls/bottom/wall_3","bastion/treasure/walls/entrance_wall","bastion/treasure/walls/lava_wall","bastion/treasure/walls/mid/wall_0",
  "bastion/treasure/walls/mid/wall_1","bastion/treasure/walls/mid/wall_2","bastion/treasure/walls/outer/bottom_corner","bastion/treasure/walls/outer/medium_outer_wall","bastion/treasure/walls/outer/mid_corner","bastion/treasure/walls/outer/outer_wall","bastion/treasure/walls/outer/tall_outer_wall","bastion/treasure/walls/outer/top_corner","bastion/treasure/walls/top/main_entrance","bastion/treasure/walls/top/wall_0","bastion/treasure/walls/top/wall_1","bastion/units/air_base",
  "bastion/units/center_pieces/center_0","bastion/units/center_pieces/center_1","bastion/units/center_pieces/center_2","bastion/units/edges/edge_0","bastion/units/fillers/stage_0","bastion/units/pathways/pathway_0","bastion/units/pathways/pathway_wall_0","bastion/units/rampart_plates/plate_0","bastion/units/ramparts/ramparts_0","bastion/units/ramparts/ramparts_1","bastion/units/ramparts/ramparts_2","bastion/units/stages/rot/stage_1_0",
  "bastion/units/stages/stage_0_0","bastion/units/stages/stage_0_1","bastion/units/stages/stage_0_2","bastion/units/stages/stage_0_3","bastion/units/stages/stage_1_0","bastion/units/stages/stage_1_1","bastion/units/stages/stage_1_2","bastion/units/stages/stage_1_3","bastion/units/stages/stage_2_0","bastion/units/stages/stage_2_1","bastion/units/stages/stage_3_0","bastion/units/stages/stage_3_1",
  "bastion/units/stages/stage_3_2","bastion/units/stages/stage_3_3","bastion/units/wall_units/edge_0_large","bastion/units/wall_units/unit_0","bastion/units/walls/connected_wall","bastion/units/walls/wall_base","desert_well/suspicious_sand","desert_well/well","empty","end_city/base_floor","end_city/base_roof","end_city/bridge_end",
  "end_city/bridge_gentle_stairs","end_city/bridge_piece","end_city/bridge_steep_stairs","end_city/fat_tower_base","end_city/fat_tower_middle","end_city/fat_tower_top","end_city/second_floor_1","end_city/second_floor_2","end_city/second_roof","end_city/ship","end_city/third_floor_1","end_city/third_floor_2",
  "end_city/third_roof","end_city/tower_base","end_city/tower_floor","end_city/tower_piece","end_city/tower_top","fossil/skull_1","fossil/skull_1_coal","fossil/skull_2","fossil/skull_2_coal","fossil/skull_3","fossil/skull_3_coal","fossil/skull_4",
  "fossil/skull_4_coal","fossil/spine_1","fossil/spine_1_coal","fossil/spine_2","fossil/spine_2_coal","fossil/spine_3","fossil/spine_3_coal","fossil/spine_4","fossil/spine_4_coal","igloo/bottom","igloo/middle","igloo/top",
  "nether_fossils/fossil_1","nether_fossils/fossil_10","nether_fossils/fossil_11","nether_fossils/fossil_12","nether_fossils/fossil_13","nether_fossils/fossil_14","nether_fossils/fossil_2","nether_fossils/fossil_3","nether_fossils/fossil_4","nether_fossils/fossil_5","nether_fossils/fossil_6","nether_fossils/fossil_7",
  "nether_fossils/fossil_8","nether_fossils/fossil_9","pillager_outpost/base_plate","pillager_outpost/feature_cage1","pillager_outpost/feature_cage2","pillager_outpost/feature_cage_with_allays","pillager_outpost/feature_logs","pillager_outpost/feature_plate","pillager_outpost/feature_targets","pillager_outpost/feature_tent1","pillager_outpost/feature_tent2","pillager_outpost/watchtower",
  "pillager_outpost/watchtower_overgrown","ruined_portal/giant_portal_1","ruined_portal/giant_portal_2","ruined_portal/giant_portal_3","ruined_portal/portal_1","ruined_portal/portal_10","ruined_portal/portal_2","ruined_portal/portal_3","ruined_portal/portal_4","ruined_portal/portal_5","ruined_portal/portal_6","ruined_portal/portal_7",
  "ruined_portal/portal_8","ruined_portal/portal_9","shipwreck/rightsideup_backhalf","shipwreck/rightsideup_backhalf_degraded","shipwreck/rightsideup_fronthalf","shipwreck/rightsideup_fronthalf_degraded","shipwreck/rightsideup_full","shipwreck/rightsideup_full_degraded","shipwreck/sideways_backhalf","shipwreck/sideways_backhalf_degraded","shipwreck/sideways_fronthalf","shipwreck/sideways_fronthalf_degraded",
  "shipwreck/sideways_full","shipwreck/sideways_full_degraded","shipwreck/upsidedown_backhalf","shipwreck/upsidedown_backhalf_degraded","shipwreck/upsidedown_fronthalf","shipwreck/upsidedown_fronthalf_degraded","shipwreck/upsidedown_full","shipwreck/upsidedown_full_degraded","shipwreck/with_mast","shipwreck/with_mast_degraded","spring/sulfur_spring_extra_large_1","spring/sulfur_spring_large_1",
  "spring/sulfur_spring_large_2","spring/sulfur_spring_medium_1","spring/sulfur_spring_medium_2","spring/sulfur_spring_medium_3","spring/sulfur_spring_small_1","spring/sulfur_spring_small_2","spring/sulfur_spring_small_3","spring/sulfur_spring_small_4","trail_ruins/buildings/group_full_1","trail_ruins/buildings/group_full_2","trail_ruins/buildings/group_full_3","trail_ruins/buildings/group_full_4",
  "trail_ruins/buildings/group_full_5","trail_ruins/buildings/group_hall_1","trail_ruins/buildings/group_hall_2","trail_ruins/buildings/group_hall_3","trail_ruins/buildings/group_hall_4","trail_ruins/buildings/group_hall_5","trail_ruins/buildings/group_lower_1","trail_ruins/buildings/group_lower_2","trail_ruins/buildings/group_lower_3","trail_ruins/buildings/group_lower_4","trail_ruins/buildings/group_lower_5","trail_ruins/buildings/group_room_1",
  "trail_ruins/buildings/group_room_2","trail_ruins/buildings/group_room_3","trail_ruins/buildings/group_room_4","trail_ruins/buildings/group_room_5","trail_ruins/buildings/group_upper_1","trail_ruins/buildings/group_upper_2","trail_ruins/buildings/group_upper_3","trail_ruins/buildings/group_upper_4","trail_ruins/buildings/group_upper_5","trail_ruins/buildings/large_room_1","trail_ruins/buildings/large_room_2","trail_ruins/buildings/large_room_3",
  "trail_ruins/buildings/large_room_4","trail_ruins/buildings/large_room_5","trail_ruins/buildings/one_room_1","trail_ruins/buildings/one_room_2","trail_ruins/buildings/one_room_3","trail_ruins/buildings/one_room_4","trail_ruins/buildings/one_room_5","trail_ruins/decor/decor_1","trail_ruins/decor/decor_2","trail_ruins/decor/decor_3","trail_ruins/decor/decor_4","trail_ruins/decor/decor_5",
  "trail_ruins/decor/decor_6","trail_ruins/decor/decor_7","trail_ruins/roads/long_road_end","trail_ruins/roads/road_end_1","trail_ruins/roads/road_section_1","trail_ruins/roads/road_section_2","trail_ruins/roads/road_section_3","trail_ruins/roads/road_section_4","trail_ruins/roads/road_spacer_1","trail_ruins/tower/hall_1","trail_ruins/tower/hall_2","trail_ruins/tower/hall_3",
  "trail_ruins/tower/hall_4","trail_ruins/tower/hall_5","trail_ruins/tower/large_hall_1","trail_ruins/tower/large_hall_2","trail_ruins/tower/large_hall_3","trail_ruins/tower/large_hall_4","trail_ruins/tower/large_hall_5","trail_ruins/tower/one_room_1","trail_ruins/tower/one_room_2","trail_ruins/tower/one_room_3","trail_ruins/tower/one_room_4","trail_ruins/tower/one_room_5",
  "trail_ruins/tower/platform_1","trail_ruins/tower/platform_2","trail_ruins/tower/platform_3","trail_ruins/tower/platform_4","trail_ruins/tower/platform_5","trail_ruins/tower/stable_1","trail_ruins/tower/stable_2","trail_ruins/tower/stable_3","trail_ruins/tower/stable_4","trail_ruins/tower/stable_5","trail_ruins/tower/tower_1","trail_ruins/tower/tower_2",
  "trail_ruins/tower/tower_3","trail_ruins/tower/tower_4","trail_ruins/tower/tower_5","trail_ruins/tower/tower_top_1","trail_ruins/tower/tower_top_2","trail_ruins/tower/tower_top_3","trail_ruins/tower/tower_top_4","trail_ruins/tower/tower_top_5","trial_chambers/chamber/addon/c1_breeze","trial_chambers/chamber/addon/full_corner_column","trial_chambers/chamber/addon/full_stacked_walkway","trial_chambers/chamber/addon/full_stacked_walkway_2",
  "trial_chambers/chamber/addon/grate_bridge","trial_chambers/chamber/addon/hanging_platform","trial_chambers/chamber/addon/lower_staircase_down","trial_chambers/chamber/addon/short_grate_platform","trial_chambers/chamber/addon/short_platform","trial_chambers/chamber/addon/walkway_with_bridge_1","trial_chambers/chamber/assembly","trial_chambers/chamber/assembly/cover_1","trial_chambers/chamber/assembly/cover_2","trial_chambers/chamber/assembly/cover_3","trial_chambers/chamber/assembly/cover_4","trial_chambers/chamber/assembly/cover_5",
  "trial_chambers/chamber/assembly/cover_6","trial_chambers/chamber/assembly/cover_7","trial_chambers/chamber/assembly/full_column","trial_chambers/chamber/assembly/hanging_1","trial_chambers/chamber/assembly/hanging_2","trial_chambers/chamber/assembly/hanging_3","trial_chambers/chamber/assembly/hanging_4","trial_chambers/chamber/assembly/hanging_5","trial_chambers/chamber/assembly/left_staircase_1","trial_chambers/chamber/assembly/left_staircase_2","trial_chambers/chamber/assembly/left_staircase_3","trial_chambers/chamber/assembly/platform_1",
  "trial_chambers/chamber/assembly/right_staircase_1","trial_chambers/chamber/assembly/right_staircase_2","trial_chambers/chamber/assembly/right_staircase_3","trial_chambers/chamber/assembly/spawner_1","trial_chambers/chamber/chamber_1","trial_chambers/chamber/chamber_2","trial_chambers/chamber/chamber_4","trial_chambers/chamber/chamber_8","trial_chambers/chamber/entrance_cap","trial_chambers/chamber/eruption","trial_chambers/chamber/eruption/breeze_slice_1","trial_chambers/chamber/eruption/center_1",
  "trial_chambers/chamber/eruption/quadrant_1","trial_chambers/chamber/eruption/quadrant_2","trial_chambers/chamber/eruption/quadrant_3","trial_chambers/chamber/eruption/quadrant_4","trial_chambers/chamber/eruption/quadrant_5","trial_chambers/chamber/eruption/slice_1","trial_chambers/chamber/eruption/slice_2","trial_chambers/chamber/eruption/slice_3","trial_chambers/chamber/pedestal","trial_chambers/chamber/pedestal/center_1","trial_chambers/chamber/pedestal/ominous_slice_1","trial_chambers/chamber/pedestal/quadrant_1",
  "trial_chambers/chamber/pedestal/quadrant_2","trial_chambers/chamber/pedestal/quadrant_3","trial_chambers/chamber/pedestal/slice_1","trial_chambers/chamber/pedestal/slice_2","trial_chambers/chamber/pedestal/slice_3","trial_chambers/chamber/pedestal/slice_4","trial_chambers/chamber/pedestal/slice_5","trial_chambers/chamber/slanted","trial_chambers/chamber/slanted/center","trial_chambers/chamber/slanted/hallway_1","trial_chambers/chamber/slanted/hallway_2","trial_chambers/chamber/slanted/hallway_3",
  "trial_chambers/chamber/slanted/ominous_upper_arm_1","trial_chambers/chamber/slanted/quadrant_1","trial_chambers/chamber/slanted/quadrant_2","trial_chambers/chamber/slanted/quadrant_3","trial_chambers/chamber/slanted/quadrant_4","trial_chambers/chamber/slanted/ramp_1","trial_chambers/chamber/slanted/ramp_2","trial_chambers/chamber/slanted/ramp_3","trial_chambers/chamber/slanted/ramp_4","trial_chambers/chests/connectors/supply","trial_chambers/chests/supply","trial_chambers/corridor/addon/arrow_dispenser",
  "trial_chambers/corridor/addon/bridge_lower","trial_chambers/corridor/addon/chandelier_upper","trial_chambers/corridor/addon/decoration_upper","trial_chambers/corridor/addon/display_1","trial_chambers/corridor/addon/display_2","trial_chambers/corridor/addon/display_3","trial_chambers/corridor/addon/head_upper","trial_chambers/corridor/addon/ladder_to_middle","trial_chambers/corridor/addon/open_walkway","trial_chambers/corridor/addon/open_walkway_upper","trial_chambers/corridor/addon/reward_upper","trial_chambers/corridor/addon/staircase",
  "trial_chambers/corridor/addon/wall","trial_chambers/corridor/addon/walled_walkway","trial_chambers/corridor/atrium/bogged_relief","trial_chambers/corridor/atrium/breeze_relief","trial_chambers/corridor/atrium/grand_staircase_1","trial_chambers/corridor/atrium/grand_staircase_2","trial_chambers/corridor/atrium/grand_staircase_3","trial_chambers/corridor/atrium/spider_relief","trial_chambers/corridor/atrium/spiral_relief","trial_chambers/corridor/atrium_1","trial_chambers/corridor/end_1","trial_chambers/corridor/end_2",
  "trial_chambers/corridor/entrance_1","trial_chambers/corridor/entrance_2","trial_chambers/corridor/entrance_3","trial_chambers/corridor/first_plate","trial_chambers/corridor/second_plate","trial_chambers/corridor/straight_1","trial_chambers/corridor/straight_2","trial_chambers/corridor/straight_3","trial_chambers/corridor/straight_4","trial_chambers/corridor/straight_5","trial_chambers/corridor/straight_6","trial_chambers/corridor/straight_7",
  "trial_chambers/corridor/straight_8","trial_chambers/decor/barrel","trial_chambers/decor/black_bed","trial_chambers/decor/blue_bed","trial_chambers/decor/brown_bed","trial_chambers/decor/candle_1","trial_chambers/decor/candle_2","trial_chambers/decor/candle_3","trial_chambers/decor/candle_4","trial_chambers/decor/cyan_bed","trial_chambers/decor/dead_bush_pot","trial_chambers/decor/disposal",
  "trial_chambers/decor/empty_pot","trial_chambers/decor/flow_pot","trial_chambers/decor/gray_bed","trial_chambers/decor/green_bed","trial_chambers/decor/guster_pot","trial_chambers/decor/light_blue_bed","trial_chambers/decor/light_gray_bed","trial_chambers/decor/lime_bed","trial_chambers/decor/magenta_bed","trial_chambers/decor/orange_bed","trial_chambers/decor/pink_bed","trial_chambers/decor/purple_bed",
  "trial_chambers/decor/red_bed","trial_chambers/decor/scrape_pot","trial_chambers/decor/undecorated_pot","trial_chambers/decor/white_bed","trial_chambers/decor/yellow_bed","trial_chambers/dispensers/chamber","trial_chambers/dispensers/floor_dispenser","trial_chambers/dispensers/wall_dispenser","trial_chambers/hallway/cache_1","trial_chambers/hallway/corner_staircase","trial_chambers/hallway/corner_staircase_down","trial_chambers/hallway/corridor_connector_1",
  "trial_chambers/hallway/encounter_1","trial_chambers/hallway/encounter_2","trial_chambers/hallway/encounter_3","trial_chambers/hallway/encounter_4","trial_chambers/hallway/encounter_5","trial_chambers/hallway/left_corner","trial_chambers/hallway/long_straight_staircase","trial_chambers/hallway/long_straight_staircase_down","trial_chambers/hallway/lower_hallway_connector","trial_chambers/hallway/right_corner","trial_chambers/hallway/rubble","trial_chambers/hallway/rubble_chamber",
  "trial_chambers/hallway/rubble_chamber_thin","trial_chambers/hallway/rubble_thin","trial_chambers/hallway/straight","trial_chambers/hallway/straight_staircase","trial_chambers/hallway/straight_staircase_down","trial_chambers/hallway/trapped_staircase","trial_chambers/hallway/upper_hallway_connector","trial_chambers/intersection/intersection_1","trial_chambers/intersection/intersection_2","trial_chambers/intersection/intersection_3","trial_chambers/reward/ominous_vault","trial_chambers/reward/vault",
  "trial_chambers/spawner/breeze/breeze","trial_chambers/spawner/connectors/breeze","trial_chambers/spawner/connectors/melee","trial_chambers/spawner/connectors/ranged","trial_chambers/spawner/connectors/slow_ranged","trial_chambers/spawner/connectors/small_melee","trial_chambers/spawner/melee/husk","trial_chambers/spawner/melee/spider","trial_chambers/spawner/melee/zombie","trial_chambers/spawner/ranged/poison_skeleton","trial_chambers/spawner/ranged/skeleton","trial_chambers/spawner/ranged/stray",
  "trial_chambers/spawner/slow_ranged/poison_skeleton","trial_chambers/spawner/slow_ranged/skeleton","trial_chambers/spawner/slow_ranged/stray","trial_chambers/spawner/small_melee/baby_zombie","trial_chambers/spawner/small_melee/cave_spider","trial_chambers/spawner/small_melee/silverfish","trial_chambers/spawner/small_melee/slime","underwater_ruin/big_brick_1","underwater_ruin/big_brick_2","underwater_ruin/big_brick_3","underwater_ruin/big_brick_8","underwater_ruin/big_cracked_1",
  "underwater_ruin/big_cracked_2","underwater_ruin/big_cracked_3","underwater_ruin/big_cracked_8","underwater_ruin/big_mossy_1","underwater_ruin/big_mossy_2","underwater_ruin/big_mossy_3","underwater_ruin/big_mossy_8","underwater_ruin/big_warm_4","underwater_ruin/big_warm_5","underwater_ruin/big_warm_6","underwater_ruin/big_warm_7","underwater_ruin/brick_1",
  "underwater_ruin/brick_2","underwater_ruin/brick_3","underwater_ruin/brick_4","underwater_ruin/brick_5","underwater_ruin/brick_6","underwater_ruin/brick_7","underwater_ruin/brick_8","underwater_ruin/cracked_1","underwater_ruin/cracked_2","underwater_ruin/cracked_3","underwater_ruin/cracked_4","underwater_ruin/cracked_5",
  "underwater_ruin/cracked_6","underwater_ruin/cracked_7","underwater_ruin/cracked_8","underwater_ruin/mossy_1","underwater_ruin/mossy_2","underwater_ruin/mossy_3","underwater_ruin/mossy_4","underwater_ruin/mossy_5","underwater_ruin/mossy_6","underwater_ruin/mossy_7","underwater_ruin/mossy_8","underwater_ruin/warm_1",
  "underwater_ruin/warm_2","underwater_ruin/warm_3","underwater_ruin/warm_4","underwater_ruin/warm_5","underwater_ruin/warm_6","underwater_ruin/warm_7","underwater_ruin/warm_8","village/common/animals/cat_black","village/common/animals/cat_british","village/common/animals/cat_calico","village/common/animals/cat_jellie","village/common/animals/cat_persian",
  "village/common/animals/cat_ragdoll","village/common/animals/cat_red","village/common/animals/cat_siamese","village/common/animals/cat_tabby","village/common/animals/cat_white","village/common/animals/cows_1","village/common/animals/horses_1","village/common/animals/horses_2","village/common/animals/horses_3","village/common/animals/horses_4","village/common/animals/horses_5","village/common/animals/pigs_1",
  "village/common/animals/sheep_1","village/common/animals/sheep_2","village/common/iron_golem","village/common/well_bottom","village/decays/grass_11x13","village/decays/grass_16x16","village/decays/grass_9x9","village/desert/camel_spawn","village/desert/desert_lamp_1","village/desert/houses/desert_animal_pen_1","village/desert/houses/desert_animal_pen_2","village/desert/houses/desert_armorer_1",
  "village/desert/houses/desert_butcher_shop_1","village/desert/houses/desert_cartographer_house_1","village/desert/houses/desert_farm_1","village/desert/houses/desert_farm_2","village/desert/houses/desert_fisher_1","village/desert/houses/desert_fletcher_house_1","village/desert/houses/desert_large_farm_1","village/desert/houses/desert_library_1","village/desert/houses/desert_mason_1","village/desert/houses/desert_medium_house_1","village/desert/houses/desert_medium_house_2","village/desert/houses/desert_shepherd_house_1",
  "village/desert/houses/desert_small_house_1","village/desert/houses/desert_small_house_2","village/desert/houses/desert_small_house_3","village/desert/houses/desert_small_house_4","village/desert/houses/desert_small_house_5","village/desert/houses/desert_small_house_6","village/desert/houses/desert_small_house_7","village/desert/houses/desert_small_house_8","village/desert/houses/desert_tannery_1","village/desert/houses/desert_temple_1","village/desert/houses/desert_temple_2","village/desert/houses/desert_tool_smith_1",
  "village/desert/houses/desert_weaponsmith_1","village/desert/streets/corner_01","village/desert/streets/corner_02","village/desert/streets/crossroad_01","village/desert/streets/crossroad_02","village/desert/streets/crossroad_03","village/desert/streets/square_01","village/desert/streets/square_02","village/desert/streets/straight_01","village/desert/streets/straight_02","village/desert/streets/straight_03","village/desert/streets/turn_01",
  "village/desert/terminators/terminator_01","village/desert/terminators/terminator_02","village/desert/town_centers/desert_meeting_point_1","village/desert/town_centers/desert_meeting_point_2","village/desert/town_centers/desert_meeting_point_3","village/desert/villagers/baby","village/desert/villagers/nitwit","village/desert/villagers/unemployed","village/desert/zombie/houses/desert_medium_house_1","village/desert/zombie/houses/desert_medium_house_2","village/desert/zombie/houses/desert_small_house_1","village/desert/zombie/houses/desert_small_house_2",
  "village/desert/zombie/houses/desert_small_house_3","village/desert/zombie/houses/desert_small_house_4","village/desert/zombie/houses/desert_small_house_5","village/desert/zombie/houses/desert_small_house_6","village/desert/zombie/houses/desert_small_house_7","village/desert/zombie/houses/desert_small_house_8","village/desert/zombie/streets/corner_01","village/desert/zombie/streets/corner_02","village/desert/zombie/streets/crossroad_01","village/desert/zombie/streets/crossroad_02","village/desert/zombie/streets/crossroad_03","village/desert/zombie/streets/square_01",
  "village/desert/zombie/streets/square_02","village/desert/zombie/streets/straight_01","village/desert/zombie/streets/straight_02","village/desert/zombie/streets/straight_03","village/desert/zombie/streets/turn_01","village/desert/zombie/terminators/terminator_02","village/desert/zombie/town_centers/desert_meeting_point_1","village/desert/zombie/town_centers/desert_meeting_point_2","village/desert/zombie/town_centers/desert_meeting_point_3","village/desert/zombie/villagers/nitwit","village/desert/zombie/villagers/unemployed","village/plains/houses/plains_accessory_1",
  "village/plains/houses/plains_animal_pen_1","village/plains/houses/plains_animal_pen_2","village/plains/houses/plains_animal_pen_3","village/plains/houses/plains_armorer_house_1","village/plains/houses/plains_big_house_1","village/plains/houses/plains_butcher_shop_1","village/plains/houses/plains_butcher_shop_2","village/plains/houses/plains_cartographer_1","village/plains/houses/plains_fisher_cottage_1","village/plains/houses/plains_fletcher_house_1","village/plains/houses/plains_large_farm_1","village/plains/houses/plains_library_1",
  "village/plains/houses/plains_library_2","village/plains/houses/plains_masons_house_1","village/plains/houses/plains_medium_house_1","village/plains/houses/plains_medium_house_2","village/plains/houses/plains_meeting_point_4","village/plains/houses/plains_meeting_point_5","village/plains/houses/plains_shepherds_house_1","village/plains/houses/plains_small_farm_1","village/plains/houses/plains_small_house_1","village/plains/houses/plains_small_house_2","village/plains/houses/plains_small_house_3","village/plains/houses/plains_small_house_4",
  "village/plains/houses/plains_small_house_5","village/plains/houses/plains_small_house_6","village/plains/houses/plains_small_house_7","village/plains/houses/plains_small_house_8","village/plains/houses/plains_stable_1","village/plains/houses/plains_stable_2","village/plains/houses/plains_tannery_1","village/plains/houses/plains_temple_3","village/plains/houses/plains_temple_4","village/plains/houses/plains_tool_smith_1","village/plains/houses/plains_weaponsmith_1","village/plains/plains_lamp_1",
  "village/plains/streets/corner_01","village/plains/streets/corner_02","village/plains/streets/corner_03","village/plains/streets/crossroad_01","village/plains/streets/crossroad_02","village/plains/streets/crossroad_03","village/plains/streets/crossroad_04","village/plains/streets/crossroad_05","village/plains/streets/crossroad_06","village/plains/streets/straight_01","village/plains/streets/straight_02","village/plains/streets/straight_03",
  "village/plains/streets/straight_04","village/plains/streets/straight_05","village/plains/streets/straight_06","village/plains/streets/turn_01","village/plains/terminators/terminator_01","village/plains/terminators/terminator_02","village/plains/terminators/terminator_03","village/plains/terminators/terminator_04","village/plains/town_centers/plains_fountain_01","village/plains/town_centers/plains_meeting_point_1","village/plains/town_centers/plains_meeting_point_2","village/plains/town_centers/plains_meeting_point_3",
  "village/plains/villagers/baby","village/plains/villagers/nitwit","village/plains/villagers/unemployed","village/plains/zombie/houses/plains_animal_pen_3","village/plains/zombie/houses/plains_big_house_1","village/plains/zombie/houses/plains_butcher_shop_2","village/plains/zombie/houses/plains_fletcher_house_1","village/plains/zombie/houses/plains_medium_house_1","village/plains/zombie/houses/plains_medium_house_2","village/plains/zombie/houses/plains_meeting_point_4","village/plains/zombie/houses/plains_meeting_point_5","village/plains/zombie/houses/plains_shepherds_house_1",
  "village/plains/zombie/houses/plains_small_house_1","village/plains/zombie/houses/plains_small_house_2","village/plains/zombie/houses/plains_small_house_3","village/plains/zombie/houses/plains_small_house_4","village/plains/zombie/houses/plains_small_house_5","village/plains/zombie/houses/plains_small_house_6","village/plains/zombie/houses/plains_small_house_7","village/plains/zombie/houses/plains_small_house_8","village/plains/zombie/houses/plains_stable_1","village/plains/zombie/streets/corner_01","village/plains/zombie/streets/corner_02","village/plains/zombie/streets/corner_03",
  "village/plains/zombie/streets/crossroad_01","village/plains/zombie/streets/crossroad_02","village/plains/zombie/streets/crossroad_03","village/plains/zombie/streets/crossroad_04","village/plains/zombie/streets/crossroad_05","village/plains/zombie/streets/crossroad_06","village/plains/zombie/streets/straight_01","village/plains/zombie/streets/straight_02","village/plains/zombie/streets/straight_03","village/plains/zombie/streets/straight_04","village/plains/zombie/streets/straight_05","village/plains/zombie/streets/straight_06",
  "village/plains/zombie/streets/turn_01","village/plains/zombie/town_centers/plains_fountain_01","village/plains/zombie/town_centers/plains_meeting_point_1","village/plains/zombie/town_centers/plains_meeting_point_2","village/plains/zombie/town_centers/plains_meeting_point_3","village/plains/zombie/villagers/nitwit","village/plains/zombie/villagers/unemployed","village/savanna/houses/savanna_animal_pen_1","village/savanna/houses/savanna_animal_pen_2","village/savanna/houses/savanna_animal_pen_3","village/savanna/houses/savanna_armorer_1","village/savanna/houses/savanna_butchers_shop_1",
  "village/savanna/houses/savanna_butchers_shop_2","village/savanna/houses/savanna_cartographer_1","village/savanna/houses/savanna_fisher_cottage_1","village/savanna/houses/savanna_fletcher_house_1","village/savanna/houses/savanna_large_farm_1","village/savanna/houses/savanna_large_farm_2","village/savanna/houses/savanna_library_1","village/savanna/houses/savanna_mason_1","village/savanna/houses/savanna_medium_house_1","village/savanna/houses/savanna_medium_house_2","village/savanna/houses/savanna_shepherd_1","village/savanna/houses/savanna_small_farm",
  "village/savanna/houses/savanna_small_house_1","village/savanna/houses/savanna_small_house_2","village/savanna/houses/savanna_small_house_3","village/savanna/houses/savanna_small_house_4","village/savanna/houses/savanna_small_house_5","village/savanna/houses/savanna_small_house_6","village/savanna/houses/savanna_small_house_7","village/savanna/houses/savanna_small_house_8","village/savanna/houses/savanna_tannery_1","village/savanna/houses/savanna_temple_1","village/savanna/houses/savanna_temple_2","village/savanna/houses/savanna_tool_smith_1",
  "village/savanna/houses/savanna_weaponsmith_1","village/savanna/houses/savanna_weaponsmith_2","village/savanna/savanna_lamp_post_01","village/savanna/streets/corner_01","village/savanna/streets/corner_03","village/savanna/streets/crossroad_02","village/savanna/streets/crossroad_03","village/savanna/streets/crossroad_04","village/savanna/streets/crossroad_05","village/savanna/streets/crossroad_06","village/savanna/streets/crossroad_07","village/savanna/streets/split_01",
  "village/savanna/streets/split_02","village/savanna/streets/straight_02","village/savanna/streets/straight_04","village/savanna/streets/straight_05","village/savanna/streets/straight_06","village/savanna/streets/straight_08","village/savanna/streets/straight_09","village/savanna/streets/straight_10","village/savanna/streets/straight_11","village/savanna/streets/turn_01","village/savanna/terminators/terminator_05","village/savanna/town_centers/savanna_meeting_point_1",
  "village/savanna/town_centers/savanna_meeting_point_2","village/savanna/town_centers/savanna_meeting_point_3","village/savanna/town_centers/savanna_meeting_point_4","village/savanna/villagers/baby","village/savanna/villagers/nitwit","village/savanna/villagers/unemployed","village/savanna/zombie/houses/savanna_animal_pen_2","village/savanna/zombie/houses/savanna_animal_pen_3","village/savanna/zombie/houses/savanna_large_farm_2","village/savanna/zombie/houses/savanna_medium_house_1","village/savanna/zombie/houses/savanna_medium_house_2","village/savanna/zombie/houses/savanna_small_house_1",
  "village/savanna/zombie/houses/savanna_small_house_2","village/savanna/zombie/houses/savanna_small_house_3","village/savanna/zombie/houses/savanna_small_house_4","village/savanna/zombie/houses/savanna_small_house_5","village/savanna/zombie/houses/savanna_small_house_6","village/savanna/zombie/houses/savanna_small_house_7","village/savanna/zombie/houses/savanna_small_house_8","village/savanna/zombie/streets/corner_01","village/savanna/zombie/streets/corner_03","village/savanna/zombie/streets/crossroad_02","village/savanna/zombie/streets/crossroad_03","village/savanna/zombie/streets/crossroad_04",
  "village/savanna/zombie/streets/crossroad_05","village/savanna/zombie/streets/crossroad_06","village/savanna/zombie/streets/crossroad_07","village/savanna/zombie/streets/split_01","village/savanna/zombie/streets/split_02","village/savanna/zombie/streets/straight_02","village/savanna/zombie/streets/straight_04","village/savanna/zombie/streets/straight_05","village/savanna/zombie/streets/straight_06","village/savanna/zombie/streets/straight_08","village/savanna/zombie/streets/straight_09","village/savanna/zombie/streets/straight_10",
  "village/savanna/zombie/streets/straight_11","village/savanna/zombie/streets/turn_01","village/savanna/zombie/terminators/terminator_05","village/savanna/zombie/town_centers/savanna_meeting_point_1","village/savanna/zombie/town_centers/savanna_meeting_point_2","village/savanna/zombie/town_centers/savanna_meeting_point_3","village/savanna/zombie/town_centers/savanna_meeting_point_4","village/savanna/zombie/villagers/nitwit","village/savanna/zombie/villagers/unemployed","village/snowy/houses/snowy_animal_pen_1","village/snowy/houses/snowy_animal_pen_2","village/snowy/houses/snowy_armorer_house_1",
  "village/snowy/houses/snowy_armorer_house_2","village/snowy/houses/snowy_butchers_shop_1","village/snowy/houses/snowy_butchers_shop_2","village/snowy/houses/snowy_cartographer_house_1","village/snowy/houses/snowy_farm_1","village/snowy/houses/snowy_farm_2","village/snowy/houses/snowy_fisher_cottage","village/snowy/houses/snowy_fletcher_house_1","village/snowy/houses/snowy_library_1","village/snowy/houses/snowy_masons_house_1","village/snowy/houses/snowy_masons_house_2","village/snowy/houses/snowy_medium_house_1",
  "village/snowy/houses/snowy_medium_house_2","village/snowy/houses/snowy_medium_house_3","village/snowy/houses/snowy_shepherds_house_1","village/snowy/houses/snowy_small_house_1","village/snowy/houses/snowy_small_house_2","village/snowy/houses/snowy_small_house_3","village/snowy/houses/snowy_small_house_4","village/snowy/houses/snowy_small_house_5","village/snowy/houses/snowy_small_house_6","village/snowy/houses/snowy_small_house_7","village/snowy/houses/snowy_small_house_8","village/snowy/houses/snowy_tannery_1",
  "village/snowy/houses/snowy_temple_1","village/snowy/houses/snowy_tool_smith_1","village/snowy/houses/snowy_weapon_smith_1","village/snowy/snowy_lamp_post_01","village/snowy/snowy_lamp_post_02","village/snowy/snowy_lamp_post_03","village/snowy/streets/corner_01","village/snowy/streets/corner_02","village/snowy/streets/corner_03","village/snowy/streets/crossroad_01","village/snowy/streets/crossroad_02","village/snowy/streets/crossroad_03",
  "village/snowy/streets/crossroad_04","village/snowy/streets/crossroad_05","village/snowy/streets/crossroad_06","village/snowy/streets/square_01","village/snowy/streets/straight_01","village/snowy/streets/straight_02","village/snowy/streets/straight_03","village/snowy/streets/straight_04","village/snowy/streets/straight_06","village/snowy/streets/straight_08","village/snowy/streets/turn_01","village/snowy/town_centers/snowy_meeting_point_1",
  "village/snowy/town_centers/snowy_meeting_point_2","village/snowy/town_centers/snowy_meeting_point_3","village/snowy/villagers/baby","village/snowy/villagers/nitwit","village/snowy/villagers/unemployed","village/snowy/zombie/houses/snowy_medium_house_1","village/snowy/zombie/houses/snowy_medium_house_2","village/snowy/zombie/houses/snowy_medium_house_3","village/snowy/zombie/houses/snowy_small_house_1","village/snowy/zombie/houses/snowy_small_house_2","village/snowy/zombie/houses/snowy_small_house_3","village/snowy/zombie/houses/snowy_small_house_4",
  "village/snowy/zombie/houses/snowy_small_house_5","village/snowy/zombie/houses/snowy_small_house_6","village/snowy/zombie/houses/snowy_small_house_7","village/snowy/zombie/houses/snowy_small_house_8","village/snowy/zombie/streets/corner_01","village/snowy/zombie/streets/corner_02","village/snowy/zombie/streets/corner_03","village/snowy/zombie/streets/crossroad_01","village/snowy/zombie/streets/crossroad_02","village/snowy/zombie/streets/crossroad_03","village/snowy/zombie/streets/crossroad_04","village/snowy/zombie/streets/crossroad_05",
  "village/snowy/zombie/streets/crossroad_06","village/snowy/zombie/streets/square_01","village/snowy/zombie/streets/straight_01","village/snowy/zombie/streets/straight_02","village/snowy/zombie/streets/straight_03","village/snowy/zombie/streets/straight_04","village/snowy/zombie/streets/straight_06","village/snowy/zombie/streets/straight_08","village/snowy/zombie/streets/turn_01","village/snowy/zombie/town_centers/snowy_meeting_point_1","village/snowy/zombie/town_centers/snowy_meeting_point_2","village/snowy/zombie/town_centers/snowy_meeting_point_3",
  "village/snowy/zombie/villagers/nitwit","village/snowy/zombie/villagers/unemployed","village/taiga/houses/taiga_animal_pen_1","village/taiga/houses/taiga_armorer_2","village/taiga/houses/taiga_armorer_house_1","village/taiga/houses/taiga_butcher_shop_1","village/taiga/houses/taiga_cartographer_house_1","village/taiga/houses/taiga_fisher_cottage_1","village/taiga/houses/taiga_fletcher_house_1","village/taiga/houses/taiga_large_farm_1","village/taiga/houses/taiga_large_farm_2","village/taiga/houses/taiga_library_1",
  "village/taiga/houses/taiga_masons_house_1","village/taiga/houses/taiga_medium_house_1","village/taiga/houses/taiga_medium_house_2","village/taiga/houses/taiga_medium_house_3","village/taiga/houses/taiga_medium_house_4","village/taiga/houses/taiga_shepherds_house_1","village/taiga/houses/taiga_small_farm_1","village/taiga/houses/taiga_small_house_1","village/taiga/houses/taiga_small_house_2","village/taiga/houses/taiga_small_house_3","village/taiga/houses/taiga_small_house_4","village/taiga/houses/taiga_small_house_5",
  "village/taiga/houses/taiga_tannery_1","village/taiga/houses/taiga_temple_1","village/taiga/houses/taiga_tool_smith_1","village/taiga/houses/taiga_weaponsmith_1","village/taiga/houses/taiga_weaponsmith_2","village/taiga/streets/corner_01","village/taiga/streets/corner_02","village/taiga/streets/corner_03","village/taiga/streets/crossroad_01","village/taiga/streets/crossroad_02","village/taiga/streets/crossroad_03","village/taiga/streets/crossroad_04",
  "village/taiga/streets/crossroad_05","village/taiga/streets/crossroad_06","village/taiga/streets/straight_01","village/taiga/streets/straight_02","village/taiga/streets/straight_03","village/taiga/streets/straight_04","village/taiga/streets/straight_05","village/taiga/streets/straight_06","village/taiga/streets/turn_01","village/taiga/taiga_decoration_1","village/taiga/taiga_decoration_2","village/taiga/taiga_decoration_3",
  "village/taiga/taiga_decoration_4","village/taiga/taiga_decoration_5","village/taiga/taiga_decoration_6","village/taiga/taiga_lamp_post_1","village/taiga/town_centers/taiga_meeting_point_1","village/taiga/town_centers/taiga_meeting_point_2","village/taiga/villagers/baby","village/taiga/villagers/nitwit","village/taiga/villagers/unemployed","village/taiga/zombie/houses/taiga_cartographer_house_1","village/taiga/zombie/houses/taiga_fisher_cottage_1","village/taiga/zombie/houses/taiga_large_farm_2",
  "village/taiga/zombie/houses/taiga_library_1","village/taiga/zombie/houses/taiga_medium_house_1","village/taiga/zombie/houses/taiga_medium_house_2","village/taiga/zombie/houses/taiga_medium_house_3","village/taiga/zombie/houses/taiga_medium_house_4","village/taiga/zombie/houses/taiga_shepherds_house_1","village/taiga/zombie/houses/taiga_small_house_1","village/taiga/zombie/houses/taiga_small_house_2","village/taiga/zombie/houses/taiga_small_house_3","village/taiga/zombie/houses/taiga_small_house_4","village/taiga/zombie/houses/taiga_small_house_5","village/taiga/zombie/houses/taiga_temple_1",
  "village/taiga/zombie/houses/taiga_tool_smith_1","village/taiga/zombie/houses/taiga_weaponsmith_2","village/taiga/zombie/streets/corner_01","village/taiga/zombie/streets/corner_02","village/taiga/zombie/streets/corner_03","village/taiga/zombie/streets/crossroad_01","village/taiga/zombie/streets/crossroad_02","village/taiga/zombie/streets/crossroad_03","village/taiga/zombie/streets/crossroad_04","village/taiga/zombie/streets/crossroad_05","village/taiga/zombie/streets/crossroad_06","village/taiga/zombie/streets/straight_01",
  "village/taiga/zombie/streets/straight_02","village/taiga/zombie/streets/straight_03","village/taiga/zombie/streets/straight_04","village/taiga/zombie/streets/straight_05","village/taiga/zombie/streets/straight_06","village/taiga/zombie/streets/turn_01","village/taiga/zombie/town_centers/taiga_meeting_point_1","village/taiga/zombie/town_centers/taiga_meeting_point_2","village/taiga/zombie/villagers/nitwit","village/taiga/zombie/villagers/unemployed","woodland_mansion/1x1_a1","woodland_mansion/1x1_a2",
  "woodland_mansion/1x1_a3","woodland_mansion/1x1_a4","woodland_mansion/1x1_a5","woodland_mansion/1x1_as1","woodland_mansion/1x1_as2","woodland_mansion/1x1_as3","woodland_mansion/1x1_as4","woodland_mansion/1x1_b1","woodland_mansion/1x1_b2","woodland_mansion/1x1_b3","woodland_mansion/1x1_b4","woodland_mansion/1x1_b5",
  "woodland_mansion/1x2_a1","woodland_mansion/1x2_a2","woodland_mansion/1x2_a3","woodland_mansion/1x2_a4","woodland_mansion/1x2_a5","woodland_mansion/1x2_a6","woodland_mansion/1x2_a7","woodland_mansion/1x2_a8","woodland_mansion/1x2_a9","woodland_mansion/1x2_b1","woodland_mansion/1x2_b2","woodland_mansion/1x2_b3",
  "woodland_mansion/1x2_b4","woodland_mansion/1x2_b5","woodland_mansion/1x2_c1","woodland_mansion/1x2_c2","woodland_mansion/1x2_c3","woodland_mansion/1x2_c4","woodland_mansion/1x2_c_stairs","woodland_mansion/1x2_d1","woodland_mansion/1x2_d2","woodland_mansion/1x2_d3","woodland_mansion/1x2_d4","woodland_mansion/1x2_d5",
  "woodland_mansion/1x2_d_stairs","woodland_mansion/1x2_s1","woodland_mansion/1x2_s2","woodland_mansion/1x2_se1","woodland_mansion/2x2_a1","woodland_mansion/2x2_a2","woodland_mansion/2x2_a3","woodland_mansion/2x2_a4","woodland_mansion/2x2_b1","woodland_mansion/2x2_b2","woodland_mansion/2x2_b3","woodland_mansion/2x2_b4",
  "woodland_mansion/2x2_b5","woodland_mansion/2x2_s1","woodland_mansion/carpet_east","woodland_mansion/carpet_north","woodland_mansion/carpet_south_1","woodland_mansion/carpet_south_2","woodland_mansion/carpet_west_1","woodland_mansion/carpet_west_2","woodland_mansion/corridor_floor","woodland_mansion/entrance","woodland_mansion/indoors_door_1","woodland_mansion/indoors_door_2",
  "woodland_mansion/indoors_wall_1","woodland_mansion/indoors_wall_2","woodland_mansion/roof","woodland_mansion/roof_corner","woodland_mansion/roof_front","woodland_mansion/roof_inner_corner","woodland_mansion/small_wall","woodland_mansion/small_wall_corner","woodland_mansion/wall_corner","woodland_mansion/wall_flat","woodland_mansion/wall_window"
];
const CMD_SLOT_SOURCES = [
  "contents","container.0","container.1","container.2","container.3","container.4","container.5","container.6","container.7","container.8","container.9","container.10",
  "container.11","container.12","container.13","container.14","container.15","container.16","container.17","container.18","container.19","container.20","container.21","container.22",
  "container.23","container.24","container.25","container.26","container.27","container.28","container.29","container.30","container.31","container.32","container.33","container.34",
  "container.35","container.36","container.37","container.38","container.39","container.40","container.41","container.42","container.43","container.44","container.45","container.46",
  "container.47","container.48","container.49","container.50","container.51","container.52","container.53","container.*","hotbar.0","hotbar.1","hotbar.2","hotbar.3",
  "hotbar.4","hotbar.5","hotbar.6","hotbar.7","hotbar.8","hotbar.*","inventory.0","inventory.1","inventory.2","inventory.3","inventory.4","inventory.5",
  "inventory.6","inventory.7","inventory.8","inventory.9","inventory.10","inventory.11","inventory.12","inventory.13","inventory.14","inventory.15","inventory.16","inventory.17",
  "inventory.18","inventory.19","inventory.20","inventory.21","inventory.22","inventory.23","inventory.24","inventory.25","inventory.26","inventory.*","enderchest.0","enderchest.1",
  "enderchest.2","enderchest.3","enderchest.4","enderchest.5","enderchest.6","enderchest.7","enderchest.8","enderchest.9","enderchest.10","enderchest.11","enderchest.12","enderchest.13",
  "enderchest.14","enderchest.15","enderchest.16","enderchest.17","enderchest.18","enderchest.19","enderchest.20","enderchest.21","enderchest.22","enderchest.23","enderchest.24","enderchest.25",
  "enderchest.26","enderchest.*","mob.inventory.0","mob.inventory.1","mob.inventory.2","mob.inventory.3","mob.inventory.4","mob.inventory.5","mob.inventory.6","mob.inventory.7","mob.inventory.*","horse.0",
  "horse.1","horse.2","horse.3","horse.4","horse.5","horse.6","horse.7","horse.8","horse.9","horse.10","horse.11","horse.12",
  "horse.13","horse.14","horse.*","weapon","weapon.mainhand","weapon.offhand","weapon.*","armor.head","armor.chest","armor.legs","armor.feet","armor.body",
  "armor.*","saddle","horse.chest","player.cursor","player.crafting.0","player.crafting.1","player.crafting.2","player.crafting.3","player.crafting.*"
];
const CMD_GAMERULE_TYPES = {
  advance_time: true,
  advance_weather: true,
  allow_entering_nether_using_portals: true,
  block_drops: true,
  block_explosion_drop_decay: true,
  command_blocks_work: true,
  command_block_output: true,
  drowning_damage: true,
  elytra_movement_check: true,
  ender_pearls_vanish_on_death: true,
  entity_drops: true,
  fall_damage: true,
  fire_damage: true,
  fire_spread_radius_around_player: 3,
  forgive_dead_players: true,
  freeze_damage: true,
  global_sound_events: true,
  immediate_respawn: true,
  keep_inventory: true,
  lava_source_conversion: true,
  limited_crafting: true,
  locator_bar: true,
  log_admin_commands: true,
  max_block_modifications: 3,
  max_command_forks: 3,
  max_command_sequence_length: 3,
  max_entity_cramming: 3,
  max_minecart_speed: 3,
  max_snow_accumulation_height: 3,
  mob_drops: true,
  mob_explosion_drop_decay: true,
  mob_griefing: true,
  natural_health_regeneration: true,
  player_movement_check: true,
  players_nether_portal_creative_delay: 3,
  players_nether_portal_default_delay: 3,
  players_sleeping_percentage: 3,
  projectiles_can_break_blocks: true,
  pvp: true,
  raids: true,
  random_tick_speed: 3,
  reduced_debug_info: true,
  respawn_radius: 3,
  send_command_feedback: true,
  show_advancement_messages: true,
  show_death_messages: true,
  spawner_blocks_work: true,
  spawn_mobs: true,
  spawn_monsters: true,
  spawn_patrols: true,
  spawn_phantoms: true,
  spawn_wandering_traders: true,
  spawn_wardens: true,
  spectators_generate_chunks: true,
  spread_vines: true,
  tnt_explodes: true,
  tnt_explosion_drop_decay: true,
  universal_anger: true,
  water_source_conversion: true
};
const ITEMARG = { item: true };
const CMD_COMPONENTS = [
  'additional_trade_cost', 'attack_animation', 'attack_range', 'attribute_modifiers', 'axolotl/variant', 'banner_patterns', 'base_color', 'bees', 'block_entity_data', 'block_state', 'blocks_attacks', 'break_sound', 'brewing_fuel', 'bucket_entity_data', 'bundle_contents', 'can_break', 'can_place_on', 'cat/collar', 'cat/sound_variant', 'cat/variant', 'charged_projectiles', 'chicken/sound_variant', 'chicken/variant', 'compostable', 'consumable', 'container', 'container_loot', 'cooking_fuel', 'cow/sound_variant', 'cow/variant', 'creative_slot_lock', 'cushion/color', 'custom_data', 'custom_model_data', 'custom_name', 'damage', 'damage_resistant', 'damage_type', 'death_protection', 'debug_stick_state', 'dye', 'dyed_color', 'enchantable', 'enchantment_glint_override', 'enchantments', 'entity_data', 'equippable', 'firework_explosion', 'fireworks', 'food', 'fox/variant', 'frog/variant', 'glider', 'horse/variant', 'instrument', 'intangible_projectile', 'interact_animation', 'item_model', 'item_name', 'jukebox_playable', 'kinetic_weapon', 'llama/variant', 'lock', 'lodestone_tracker', 'lore', 'map_decorations', 'map_id', 'map_post_processing', 'max_damage', 'max_stack_size', 'minimum_attack_charge', 'mob_visibility', 'mooshroom/variant', 'note_block_sound', 'ominous_bottle_amplifier', 'painting/variant', 'parrot/variant', 'piercing_weapon', 'pig/sound_variant', 'pig/variant', 'pot_decorations', 'potion_contents', 'potion_duration_scale', 'profile', 'provides_banner_patterns', 'provides_pottery_pattern', 'provides_trim_material', 'rabbit/variant', 'rarity', 'recipes', 'repair_cost', 'repairable', 'salmon/size', 'sheep/color', 'shulker/color', 'sign_text_back', 'sign_text_front', 'stored_enchantments', 'sulfur_cube_content', 'suspicious_stew_effects', 'tool', 'tooltip_display', 'tooltip_style', 'trim', 'tropical_fish/base_color', 'tropical_fish/pattern', 'tropical_fish/pattern_color', 'unbreakable', 'use_cooldown', 'use_effects', 'use_remainder', 'vehicle', 'villager/variant', 'waxed', 'weapon', 'wolf/collar', 'wolf/sound_variant', 'wolf/variant', 'writable_book_content', 'written_book_content', 'zombie_nautilus/variant'];
const CMD_MODES = ['adventure', 'creative', 'spectator', 'survival'];
const CMD_SEL = ['@a', '@e', '@n', '@p', '@r', '@s'];
const CMD_EFFECTS = () => ['absorption', 'bad_omen', 'blindness', 'breath_of_the_nautilus', 'conduit_power', 'darkness', 'dolphins_grace', 'fire_resistance', 'glowing', 'haste', 'health_boost', 'hero_of_the_village', 'hunger', 'infested', 'instant_damage', 'instant_health', 'invisibility', 'jump_boost', 'levitation', 'luck', 'mining_fatigue', 'nausea', 'night_vision', 'oozing', 'poison', 'raid_omen', 'regeneration', 'resistance', 'saturation', 'slow_falling', 'slowness', 'speed', 'strength', 'trial_omen', 'unluck', 'water_breathing', 'weakness', 'weaving', 'wind_charged', 'wither'];
const CMD_ENCH = () => [...new Set([...(typeof ENCH !== 'undefined' ? Object.keys(ENCH) : []), ...CMD_ENCHANT_IDS])];
const CMD_RECIPES = () => ['*', ...CMD_RECIPES_IDS];
const CMD_STRUCTURE_LIST = () => CMD_STRUCTURE_IDS;
const CMD_BIOME_LIST = () => CMD_BIOME_IDS;
const CMD_STRUCTURE_TAGS = ['abandoned_camp', 'cats_spawn_as_black', 'cats_spawn_in', 'dolphin_located', 'eye_of_ender_located', 'mineshaft', 'ocean_ruin', 'on_abandoned_camp_bamboo_jungle', 'on_abandoned_camp_birch_forest', 'on_abandoned_camp_cherry_grove', 'on_abandoned_camp_dappled_forest', 'on_abandoned_camp_flower_forest', 'on_abandoned_camp_pale_garden', 'on_abandoned_camp_swamp', 'on_abandoned_camp_windswept_forest', 'on_ancient_city_maps', 'on_buried_trial_chambers_maps', 'on_desert_pyramid_maps', 'on_desert_village_maps', 'on_jungle_pyramid_maps', 'on_mineshaft_maps', 'on_ocean_monument_maps', 'on_ocean_ruin_warm_maps', 'on_plains_village_maps', 'on_savanna_village_maps', 'on_snowy_village_maps', 'on_swamp_hut_maps', 'on_taiga_village_maps', 'on_treasure_maps', 'on_woodland_mansion_maps', 'ruined_portal', 'shipwreck', 'village'];
const CMD_BIOME_TAGS = ['allows_surface_slime_spawns', 'allows_tropical_fish_spawns_at_any_height', 'has_structure/abandoned_camp_bamboo_jungle', 'has_structure/abandoned_camp_birch_forest', 'has_structure/abandoned_camp_cherry_grove', 'has_structure/abandoned_camp_dappled_forest', 'has_structure/abandoned_camp_flower_forest', 'has_structure/abandoned_camp_forest', 'has_structure/abandoned_camp_meadow', 'has_structure/abandoned_camp_old_growth_birch_forest', 'has_structure/abandoned_camp_old_growth_pine_taiga', 'has_structure/abandoned_camp_old_growth_spruce_taiga', 'has_structure/abandoned_camp_pale_garden', 'has_structure/abandoned_camp_savanna', 'has_structure/abandoned_camp_snowy_taiga', 'has_structure/abandoned_camp_sparse_jungle', 'has_structure/abandoned_camp_swamp', 'has_structure/abandoned_camp_taiga', 'has_structure/abandoned_camp_windswept_forest', 'has_structure/abandoned_camp_wooded_badlands', 'has_structure/ancient_city', 'has_structure/bastion_remnant', 'has_structure/buried_treasure', 'has_structure/desert_pyramid', 'has_structure/end_city', 'has_structure/igloo', 'has_structure/jungle_temple', 'has_structure/mineshaft', 'has_structure/mineshaft_mesa', 'has_structure/nether_fortress', 'has_structure/nether_fossil', 'has_structure/ocean_monument', 'has_structure/ocean_ruin_cold', 'has_structure/ocean_ruin_warm', 'has_structure/pillager_outpost', 'has_structure/ruined_portal_desert', 'has_structure/ruined_portal_jungle', 'has_structure/ruined_portal_mountain', 'has_structure/ruined_portal_nether', 'has_structure/ruined_portal_ocean', 'has_structure/ruined_portal_standard', 'has_structure/ruined_portal_swamp', 'has_structure/shipwreck', 'has_structure/shipwreck_beached', 'has_structure/stronghold', 'has_structure/swamp_hut', 'has_structure/trail_ruins', 'has_structure/trial_chambers', 'has_structure/village_desert', 'has_structure/village_plains', 'has_structure/village_savanna', 'has_structure/village_snowy', 'has_structure/village_taiga', 'has_structure/woodland_mansion', 'is_badlands', 'is_beach', 'is_deep_ocean', 'is_end', 'is_forest', 'is_hill', 'is_jungle', 'is_mountain', 'is_nether', 'is_ocean', 'is_overworld', 'is_river', 'is_savanna', 'is_taiga', 'mineshaft_blocking', 'more_frequent_drowned_spawns', 'polar_bears_spawn_on_alternate_blocks', 'produces_corals_from_bonemeal', 'reduce_water_ambient_spawns', 'required_ocean_monument_surrounding', 'spawns_cold_variant_farm_animals', 'spawns_cold_variant_frogs', 'spawns_coral_variant_zombie_nautilus', 'spawns_gold_rabbits', 'spawns_snow_foxes', 'spawns_warm_variant_farm_animals', 'spawns_warm_variant_frogs', 'spawns_white_rabbits', 'stronghold_biased_to', 'water_on_map_outlines', 'without_wandering_trader_spawns', 'without_zombie_sieges'];
const CMD_ITEM_TAGS = ['acacia_logs', 'anvil', 'armadillo_food', 'arrows', 'axes', 'axolotl_food', 'bamboo_blocks', 'banners', 'bars', 'beacon_payment_items', 'beds', 'bee_food', 'birch_logs', 'boats', 'book_cloning_target', 'bookshelf_books', 'breaks_decorated_pots', 'brewing_potion_inputs', 'bundles', 'buttons', 'camel_food', 'camel_husk_food', 'candles', 'cat_collar_dyes', 'cat_food', 'cauldron_can_remove_dye', 'chains', 'cherry_logs', 'chest_armor', 'chest_boats', 'chicken_food', 'clonable_maps', 'cluster_max_harvestables', 'coal_ores', 'coals', 'compasses', 'completes_find_tree_tutorial', 'concrete', 'concrete_powders', 'concrete_slabs', 'concrete_stairs', 'copper', 'copper_chests', 'copper_golem_statues', 'copper_ores', 'copper_tool_materials', 'cow_food', 'creeper_drop_music_discs', 'creeper_igniters', 'crimson_stems', 'cushions', 'dampens_vibrations', 'dark_oak_logs', 'decorated_pot_ingredients', 'decorated_pot_sherds', 'diamond_ores', 'diamond_tool_materials', 'dirt', 'doors', 'douses_campfires', 'drowned_preferred_weapons', 'duplicates_allays', 'dyes', 'eggs', 'emerald_ores', 'enchantable/armor', 'enchantable/bow', 'enchantable/chest_armor', 'enchantable/crossbow', 'enchantable/durability', 'enchantable/equippable', 'enchantable/fire_aspect', 'enchantable/fishing', 'enchantable/foot_armor', 'enchantable/head_armor', 'enchantable/leg_armor', 'enchantable/lunge', 'enchantable/mace', 'enchantable/melee_weapon', 'enchantable/mining', 'enchantable/mining_loot', 'enchantable/sharp_weapon', 'enchantable/sweeping', 'enchantable/trident', 'enchantable/vanishing', 'enchantable/weapon', 'extendable_maps', 'fence_gates', 'fences', 'fishes', 'flowers', 'foot_armor', 'fox_food', 'freeze_immune_wearables', 'frog_food', 'furnace_fuel_bottom_takeable', 'furnace_minecart_fuel', 'gaze_disguise_equipment', 'glazed_terracotta', 'goat_food', 'gold_ores', 'gold_tool_materials', 'grass_blocks', 'hanging_signs', 'happy_ghast_food', 'happy_ghast_tempt_items', 'harnesses', 'head_armor', 'hoes', 'hoglin_food', 'horse_food', 'horse_tempt_items', 'ignored_by_piglin_babies', 'iron_ores', 'iron_tool_materials', 'jungle_logs', 'lanterns', 'lapis_ores', 'leaves', 'lectern_books', 'leg_armor', 'lightning_rods', 'llama_food', 'llama_tempt_items', 'logs', 'logs_that_burn', 'loom_dyes', 'loom_patterns', 'mangrove_logs', 'map_invisibility_equipment', 'meat', 'metal_nuggets', 'moss_blocks', 'mud', 'mushrooms', 'nautilus_bucket_food', 'nautilus_food', 'nautilus_taming_items', 'netherite_tool_materials', 'non_flammable_wood', 'noteblock_top_instruments', 'oak_logs', 'ocelot_food', 'ores', 'pale_oak_logs', 'panda_eats_from_ground', 'panda_food', 'parrot_food', 'parrot_poisonous_food', 'pickaxes', 'pig_food', 'piglin_food', 'piglin_loved', 'piglin_preferred_weapons', 'piglin_repellents', 'piglin_safe_armor', 'pillager_preferred_weapons', 'planks', 'poplar_logs', 'rabbit_food', 'rails', 'redstone_ores', 'repairs_chain_armor', 'repairs_copper_armor', 'repairs_diamond_armor', 'repairs_gold_armor', 'repairs_iron_armor', 'repairs_leather_armor', 'repairs_netherite_armor', 'repairs_turtle_helmet', 'repairs_wolf_armor', 'sand', 'saplings', 'shearable_from_copper_golem', 'sheep_food', 'shovels', 'shulker_boxes', 'signs', 'skeleton_preferred_weapons', 'skulls', 'slabs', 'small_flowers', 'smelts_to_glass', 'sniffer_food', 'soul_fire_base_blocks', 'spears', 'spruce_logs', 'stairs', 'stone_bricks', 'stone_buttons', 'stone_crafting_materials', 'stone_tool_materials', 'strider_food', 'strider_tempt_items', 'sulfur_cube_archetype/bouncy', 'sulfur_cube_archetype/explosive', 'sulfur_cube_archetype/fast_flat', 'sulfur_cube_archetype/fast_sliding', 'sulfur_cube_archetype/high_resistance', 'sulfur_cube_archetype/hot', 'sulfur_cube_archetype/light', 'sulfur_cube_archetype/regular', 'sulfur_cube_archetype/slow_bouncy', 'sulfur_cube_archetype/slow_flat', 'sulfur_cube_archetype/slow_sliding', 'sulfur_cube_archetype/sticky', 'sulfur_cube_food', 'sulfur_cube_swallowable', 'swords', 'terracotta', 'trapdoors', 'trim_materials', 'trimmable_armor', 'turtle_food', 'villager_picks_up', 'villager_plantable_seeds', 'walls', 'warped_stems', 'wart_blocks', 'wither_skeleton_disliked_weapons', 'wolf_collar_dyes', 'wolf_food', 'wooden_buttons', 'wooden_doors', 'wooden_fences', 'wooden_pressure_plates', 'wooden_shelves', 'wooden_slabs', 'wooden_stairs', 'wooden_tool_materials', 'wooden_trapdoors', 'wool', 'wool_carpets', 'wool_slabs', 'wool_stairs', 'zombie_horse_food'];
const CMD_POI_TAGS = ['acquirable_job_site', 'bee_home', 'village'];
const CMD_POI_TYPES = ['armorer', 'beehive', 'bee_nest', 'butcher', 'cartographer', 'cleric', 'farmer', 'fisherman', 'fletcher', 'home', 'leatherworker', 'librarian', 'lightning_rod', 'lodestone', 'mason', 'meeting', 'nether_portal', 'shepherd', 'test_instance', 'toolsmith', 'weaponsmith'];
const CMD_DIALOGS = () => CMD_DIALOG_IDS;
const CMD_FEATURES = () => CMD_FEATURE_IDS;
const CMD_TEMPLATE_POOLS = () => CMD_TEMPLATE_POOL_IDS;
const CMD_LOOT_TABLES = () => CMD_LOOT_TABLE_IDS;
const CMD_FLOAT_PROVIDERS = () => CMD_FLOAT_PROVIDER_IDS;
const CMD_INT_PROVIDERS = () => CMD_INT_PROVIDER_IDS;
const CMD_PREDICATES = () => CMD_PREDICATE_IDS;
const CMD_POST_EFFECTS = ['blur', 'creeper', 'entity_outline', 'invert', 'spider'];
const CMD_TEMPLATES = () => CMD_TEMPLATE_IDS;
const CMD_BLOCKS = () => Object.keys(BID);
const CMD_RULES = () => {
  if (typeof GAME_RULES === 'undefined') return [];
  const alias = typeof RULE_ALIAS !== 'undefined' ? RULE_ALIAS : {};
  const names = Object.keys(alias);
  for (const k of Object.keys(GAME_RULES)) if (!names.some((n) => alias[n] === k)) names.push(k);
  return names;
};
const CMD_BIOMES = ['badlands', 'bamboo_jungle', 'beach', 'birch_forest', 'cherry_grove', 'cold_ocean', 'dark_forest', 'deep_dark', 'deep_cold_ocean',
  'deep_frozen_ocean', 'deep_lukewarm_ocean', 'deep_ocean', 'desert', 'dripstone_caves', 'end_barrens', 'end_highlands', 'end_midlands', 'eroded_badlands',
  'flower_forest', 'forest', 'frozen_ocean', 'frozen_peaks', 'frozen_river', 'grove', 'ice_spikes', 'jagged_peaks', 'jungle', 'lukewarm_ocean', 'lush_caves',
  'mangrove_swamp', 'meadow', 'mushroom_fields', 'nether_wastes', 'ocean', 'old_growth_birch_forest', 'old_growth_pine_taiga', 'old_growth_spruce_taiga',
  'pale_garden', 'plains', 'river', 'savanna', 'savanna_plateau', 'small_end_islands', 'snowy_beach', 'snowy_plains', 'snowy_slopes', 'snowy_taiga',
  'soul_sand_valley', 'sparse_jungle', 'stony_peaks', 'stony_shore', 'sunflower_plains', 'swamp', 'taiga', 'the_end', 'the_void', 'warm_ocean',
  'windswept_forest', 'windswept_gravelly_hills', 'windswept_hills', 'windswept_savanna', 'crimson_forest', 'warped_forest', 'basalt_deltas'];
const CMD_ATTRIBUTES = ['air', 'air_drag_modifier', 'armor', 'armor_toughness', 'attack_damage', 'attack_knockback', 'attack_speed', 'below_name_distance', 'block_break_speed',
  'block_interaction_range', 'bounciness', 'burning_time', 'camera_distance', 'entity_interaction_range', 'explosion_knockback_resistance', 'fall_damage_multiplier',
  'flying_speed', 'follow_range', 'friction_modifier', 'gravity', 'jump_strength', 'knockback_resistance', 'luck', 'max_absorption', 'max_health', 'mining_efficiency',
  'movement_efficiency', 'movement_speed', 'name_tag_distance', 'oxygen_bonus', 'safe_fall_distance', 'scale', 'sneaking_speed', 'spawn_reinforcements', 'step_height',
  'submerged_mining_speed', 'sweeping_damage_ratio', 'tempt_range', 'water_movement_efficiency', 'waypoint_receive_range', 'waypoint_transmit_range'];
const CMD_TIME_MARKERS = ['day', 'midnight', 'night', 'noon'];
const CMD_TIMELINES = ['day', 'early_game', 'moon', 'villager_schedule'];
const CMD_CLOCKS = ['overworld', 'the_end'];
const CMD_SOUND_SOURCES = ['ambient', 'block', 'hostile', 'master', 'music', 'neutral', 'player', 'record', 'voice', 'weather'];
const CMD_RECIPES_IDS = [
  "acacia_boat","acacia_button","acacia_chest_boat","acacia_door","acacia_fence","acacia_fence_gate","acacia_hanging_sign","acacia_planks","acacia_pressure_plate","acacia_shelf","acacia_sign","acacia_slab",
  "acacia_stairs","acacia_trapdoor","acacia_wood","activator_rail","amethyst_block","andesite","andesite_slab","andesite_slab_from_andesite_stonecutting","andesite_stairs","andesite_stairs_from_andesite_stonecutting","andesite_wall","andesite_wall_from_andesite_stonecutting",
  "anvil","armor_stand","arrow","baked_potato","baked_potato_from_campfire_cooking","baked_potato_from_smoking","bamboo_block","bamboo_button","bamboo_chest_raft","bamboo_door","bamboo_fence","bamboo_fence_gate",
  "bamboo_hanging_sign","bamboo_mosaic","bamboo_mosaic_slab","bamboo_mosaic_stairs","bamboo_planks","bamboo_pressure_plate","bamboo_raft","bamboo_shelf","bamboo_sign","bamboo_slab","bamboo_stairs","bamboo_trapdoor",
  "barrel","beacon","beehive","beetroot_soup","birch_boat","birch_button","birch_chest_boat","birch_door","birch_fence","birch_fence_gate","birch_hanging_sign","birch_planks",
  "birch_pressure_plate","birch_shelf","birch_sign","birch_slab","birch_stairs","birch_trapdoor","birch_wood","black_banner","black_bed","black_bundle","black_candle","black_carpet",
  "black_concrete_powder","black_concrete_slab","black_concrete_slab_from_black_concrete_stonecutting","black_concrete_stairs","black_concrete_stairs_from_black_concrete_stonecutting","black_cushion","black_dye","black_dye_from_wither_rose","black_glazed_terracotta","black_harness","black_shulker_box","black_stained_glass",
  "black_stained_glass_pane","black_stained_glass_pane_from_glass_pane","black_terracotta","black_wool_slab","black_wool_stairs","blackstone_slab","blackstone_slab_from_blackstone_stonecutting","blackstone_stairs","blackstone_stairs_from_blackstone_stonecutting","blackstone_wall","blackstone_wall_from_blackstone_stonecutting","blast_furnace",
  "blaze_powder","blue_banner","blue_bed","blue_bundle","blue_candle","blue_carpet","blue_concrete_powder","blue_concrete_slab","blue_concrete_slab_from_blue_concrete_stonecutting","blue_concrete_stairs","blue_concrete_stairs_from_blue_concrete_stonecutting","blue_cushion",
  "blue_dye","blue_dye_from_cornflower","blue_glazed_terracotta","blue_harness","blue_ice","blue_shulker_box","blue_stained_glass","blue_stained_glass_pane","blue_stained_glass_pane_from_glass_pane","blue_terracotta","blue_wool_slab","blue_wool_stairs",
  "bolt_armor_trim_smithing_template","bolt_armor_trim_smithing_template_smithing_trim","bone_block","bone_meal","bone_meal_from_bone_block","book","bookshelf","bordure_indented_banner_pattern","bow","bowl","bread","brewing/lingering_potion_awkward_blaze_powder",
  "brewing/lingering_potion_awkward_breeze_rod","brewing/lingering_potion_awkward_cobweb","brewing/lingering_potion_awkward_ghast_tear","brewing/lingering_potion_awkward_glistering_melon_slice","brewing/lingering_potion_awkward_golden_carrot","brewing/lingering_potion_awkward_magma_cream","brewing/lingering_potion_awkward_phantom_membrane","brewing/lingering_potion_awkward_pufferfish","brewing/lingering_potion_awkward_rabbit_foot","brewing/lingering_potion_awkward_slime_block","brewing/lingering_potion_awkward_spider_eye","brewing/lingering_potion_awkward_stone",
  "brewing/lingering_potion_awkward_sugar","brewing/lingering_potion_awkward_turtle_helmet","brewing/lingering_potion_fire_resistance_redstone","brewing/lingering_potion_harming_glowstone_dust","brewing/lingering_potion_healing_fermented_spider_eye","brewing/lingering_potion_healing_glowstone_dust","brewing/lingering_potion_invisibility_redstone","brewing/lingering_potion_leaping_fermented_spider_eye","brewing/lingering_potion_leaping_glowstone_dust","brewing/lingering_potion_leaping_redstone","brewing/lingering_potion_long_leaping_fermented_spider_eye","brewing/lingering_potion_long_night_vision_fermented_spider_eye",
  "brewing/lingering_potion_long_poison_fermented_spider_eye","brewing/lingering_potion_long_swiftness_fermented_spider_eye","brewing/lingering_potion_night_vision_fermented_spider_eye","brewing/lingering_potion_night_vision_redstone","brewing/lingering_potion_poison_fermented_spider_eye","brewing/lingering_potion_poison_glowstone_dust","brewing/lingering_potion_poison_redstone","brewing/lingering_potion_regeneration_glowstone_dust","brewing/lingering_potion_regeneration_redstone","brewing/lingering_potion_slow_falling_redstone","brewing/lingering_potion_slowness_glowstone_dust","brewing/lingering_potion_slowness_redstone",
  "brewing/lingering_potion_strength_glowstone_dust","brewing/lingering_potion_strength_redstone","brewing/lingering_potion_strong_healing_fermented_spider_eye","brewing/lingering_potion_strong_poison_fermented_spider_eye","brewing/lingering_potion_swiftness_fermented_spider_eye","brewing/lingering_potion_swiftness_glowstone_dust","brewing/lingering_potion_swiftness_redstone","brewing/lingering_potion_turtle_master_glowstone_dust","brewing/lingering_potion_turtle_master_redstone","brewing/lingering_potion_water_blaze_powder","brewing/lingering_potion_water_breathing_redstone","brewing/lingering_potion_water_breeze_rod",
  "brewing/lingering_potion_water_cobweb","brewing/lingering_potion_water_fermented_spider_eye","brewing/lingering_potion_water_ghast_tear","brewing/lingering_potion_water_glistering_melon_slice","brewing/lingering_potion_water_glowstone_dust","brewing/lingering_potion_water_magma_cream","brewing/lingering_potion_water_nether_wart","brewing/lingering_potion_water_rabbit_foot","brewing/lingering_potion_water_redstone","brewing/lingering_potion_water_slime_block","brewing/lingering_potion_water_spider_eye","brewing/lingering_potion_water_stone",
  "brewing/lingering_potion_water_sugar","brewing/lingering_potion_weakness_redstone","brewing/potion_awkward_blaze_powder","brewing/potion_awkward_breeze_rod","brewing/potion_awkward_cobweb","brewing/potion_awkward_ghast_tear","brewing/potion_awkward_glistering_melon_slice","brewing/potion_awkward_golden_carrot","brewing/potion_awkward_gunpowder","brewing/potion_awkward_magma_cream","brewing/potion_awkward_phantom_membrane","brewing/potion_awkward_pufferfish",
  "brewing/potion_awkward_rabbit_foot","brewing/potion_awkward_slime_block","brewing/potion_awkward_spider_eye","brewing/potion_awkward_stone","brewing/potion_awkward_sugar","brewing/potion_awkward_turtle_helmet","brewing/potion_fire_resistance_gunpowder","brewing/potion_fire_resistance_redstone","brewing/potion_harming_glowstone_dust","brewing/potion_harming_gunpowder","brewing/potion_healing_fermented_spider_eye","brewing/potion_healing_glowstone_dust",
  "brewing/potion_healing_gunpowder","brewing/potion_infested_gunpowder","brewing/potion_invisibility_gunpowder","brewing/potion_invisibility_redstone","brewing/potion_leaping_fermented_spider_eye","brewing/potion_leaping_glowstone_dust","brewing/potion_leaping_gunpowder","brewing/potion_leaping_redstone","brewing/potion_long_fire_resistance_gunpowder","brewing/potion_long_invisibility_gunpowder","brewing/potion_long_leaping_fermented_spider_eye","brewing/potion_long_leaping_gunpowder",
  "brewing/potion_long_night_vision_fermented_spider_eye","brewing/potion_long_night_vision_gunpowder","brewing/potion_long_poison_fermented_spider_eye","brewing/potion_long_poison_gunpowder","brewing/potion_long_regeneration_gunpowder","brewing/potion_long_slow_falling_gunpowder","brewing/potion_long_slowness_gunpowder","brewing/potion_long_strength_gunpowder","brewing/potion_long_swiftness_fermented_spider_eye","brewing/potion_long_swiftness_gunpowder","brewing/potion_long_turtle_master_gunpowder","brewing/potion_long_water_breathing_gunpowder",
  "brewing/potion_long_weakness_gunpowder","brewing/potion_mundane_gunpowder","brewing/potion_night_vision_fermented_spider_eye","brewing/potion_night_vision_gunpowder","brewing/potion_night_vision_redstone","brewing/potion_oozing_gunpowder","brewing/potion_poison_fermented_spider_eye","brewing/potion_poison_glowstone_dust","brewing/potion_poison_gunpowder","brewing/potion_poison_redstone","brewing/potion_regeneration_glowstone_dust","brewing/potion_regeneration_gunpowder",
  "brewing/potion_regeneration_redstone","brewing/potion_slow_falling_gunpowder","brewing/potion_slow_falling_redstone","brewing/potion_slowness_glowstone_dust","brewing/potion_slowness_gunpowder","brewing/potion_slowness_redstone","brewing/potion_strength_glowstone_dust","brewing/potion_strength_gunpowder","brewing/potion_strength_redstone","brewing/potion_strong_harming_gunpowder","brewing/potion_strong_healing_fermented_spider_eye","brewing/potion_strong_healing_gunpowder",
  "brewing/potion_strong_leaping_gunpowder","brewing/potion_strong_poison_fermented_spider_eye","brewing/potion_strong_poison_gunpowder","brewing/potion_strong_regeneration_gunpowder","brewing/potion_strong_slowness_gunpowder","brewing/potion_strong_strength_gunpowder","brewing/potion_strong_swiftness_gunpowder","brewing/potion_strong_turtle_master_gunpowder","brewing/potion_swiftness_fermented_spider_eye","brewing/potion_swiftness_glowstone_dust","brewing/potion_swiftness_gunpowder","brewing/potion_swiftness_redstone",
  "brewing/potion_thick_gunpowder","brewing/potion_turtle_master_glowstone_dust","brewing/potion_turtle_master_gunpowder","brewing/potion_turtle_master_redstone","brewing/potion_water_blaze_powder","brewing/potion_water_breathing_gunpowder","brewing/potion_water_breathing_redstone","brewing/potion_water_breeze_rod","brewing/potion_water_cobweb","brewing/potion_water_fermented_spider_eye","brewing/potion_water_ghast_tear","brewing/potion_water_glistering_melon_slice",
  "brewing/potion_water_glowstone_dust","brewing/potion_water_gunpowder","brewing/potion_water_magma_cream","brewing/potion_water_nether_wart","brewing/potion_water_rabbit_foot","brewing/potion_water_redstone","brewing/potion_water_slime_block","brewing/potion_water_spider_eye","brewing/potion_water_stone","brewing/potion_water_sugar","brewing/potion_weakness_gunpowder","brewing/potion_weakness_redstone",
  "brewing/potion_weaving_gunpowder","brewing/potion_wind_charged_gunpowder","brewing/splash_potion_awkward_blaze_powder","brewing/splash_potion_awkward_breeze_rod","brewing/splash_potion_awkward_cobweb","brewing/splash_potion_awkward_dragon_breath","brewing/splash_potion_awkward_ghast_tear","brewing/splash_potion_awkward_glistering_melon_slice","brewing/splash_potion_awkward_golden_carrot","brewing/splash_potion_awkward_magma_cream","brewing/splash_potion_awkward_phantom_membrane","brewing/splash_potion_awkward_pufferfish",
  "brewing/splash_potion_awkward_rabbit_foot","brewing/splash_potion_awkward_slime_block","brewing/splash_potion_awkward_spider_eye","brewing/splash_potion_awkward_stone","brewing/splash_potion_awkward_sugar","brewing/splash_potion_awkward_turtle_helmet","brewing/splash_potion_fire_resistance_dragon_breath","brewing/splash_potion_fire_resistance_redstone","brewing/splash_potion_harming_dragon_breath","brewing/splash_potion_harming_glowstone_dust","brewing/splash_potion_healing_dragon_breath","brewing/splash_potion_healing_fermented_spider_eye",
  "brewing/splash_potion_healing_glowstone_dust","brewing/splash_potion_infested_dragon_breath","brewing/splash_potion_invisibility_dragon_breath","brewing/splash_potion_invisibility_redstone","brewing/splash_potion_leaping_dragon_breath","brewing/splash_potion_leaping_fermented_spider_eye","brewing/splash_potion_leaping_glowstone_dust","brewing/splash_potion_leaping_redstone","brewing/splash_potion_long_fire_resistance_dragon_breath","brewing/splash_potion_long_invisibility_dragon_breath","brewing/splash_potion_long_leaping_dragon_breath","brewing/splash_potion_long_leaping_fermented_spider_eye",
  "brewing/splash_potion_long_night_vision_dragon_breath","brewing/splash_potion_long_night_vision_fermented_spider_eye","brewing/splash_potion_long_poison_dragon_breath","brewing/splash_potion_long_poison_fermented_spider_eye","brewing/splash_potion_long_regeneration_dragon_breath","brewing/splash_potion_long_slow_falling_dragon_breath","brewing/splash_potion_long_slowness_dragon_breath","brewing/splash_potion_long_strength_dragon_breath","brewing/splash_potion_long_swiftness_dragon_breath","brewing/splash_potion_long_swiftness_fermented_spider_eye","brewing/splash_potion_long_turtle_master_dragon_breath","brewing/splash_potion_long_water_breathing_dragon_breath",
  "brewing/splash_potion_long_weakness_dragon_breath","brewing/splash_potion_mundane_dragon_breath","brewing/splash_potion_night_vision_dragon_breath","brewing/splash_potion_night_vision_fermented_spider_eye","brewing/splash_potion_night_vision_redstone","brewing/splash_potion_oozing_dragon_breath","brewing/splash_potion_poison_dragon_breath","brewing/splash_potion_poison_fermented_spider_eye","brewing/splash_potion_poison_glowstone_dust","brewing/splash_potion_poison_redstone","brewing/splash_potion_regeneration_dragon_breath","brewing/splash_potion_regeneration_glowstone_dust",
  "brewing/splash_potion_regeneration_redstone","brewing/splash_potion_slow_falling_dragon_breath","brewing/splash_potion_slow_falling_redstone","brewing/splash_potion_slowness_dragon_breath","brewing/splash_potion_slowness_glowstone_dust","brewing/splash_potion_slowness_redstone","brewing/splash_potion_strength_dragon_breath","brewing/splash_potion_strength_glowstone_dust","brewing/splash_potion_strength_redstone","brewing/splash_potion_strong_harming_dragon_breath","brewing/splash_potion_strong_healing_dragon_breath","brewing/splash_potion_strong_healing_fermented_spider_eye",
  "brewing/splash_potion_strong_leaping_dragon_breath","brewing/splash_potion_strong_poison_dragon_breath","brewing/splash_potion_strong_poison_fermented_spider_eye","brewing/splash_potion_strong_regeneration_dragon_breath","brewing/splash_potion_strong_slowness_dragon_breath","brewing/splash_potion_strong_strength_dragon_breath","brewing/splash_potion_strong_swiftness_dragon_breath","brewing/splash_potion_strong_turtle_master_dragon_breath","brewing/splash_potion_swiftness_dragon_breath","brewing/splash_potion_swiftness_fermented_spider_eye","brewing/splash_potion_swiftness_glowstone_dust","brewing/splash_potion_swiftness_redstone",
  "brewing/splash_potion_thick_dragon_breath","brewing/splash_potion_turtle_master_dragon_breath","brewing/splash_potion_turtle_master_glowstone_dust","brewing/splash_potion_turtle_master_redstone","brewing/splash_potion_water_blaze_powder","brewing/splash_potion_water_breathing_dragon_breath","brewing/splash_potion_water_breathing_redstone","brewing/splash_potion_water_breeze_rod","brewing/splash_potion_water_cobweb","brewing/splash_potion_water_dragon_breath","brewing/splash_potion_water_fermented_spider_eye","brewing/splash_potion_water_ghast_tear",
  "brewing/splash_potion_water_glistering_melon_slice","brewing/splash_potion_water_glowstone_dust","brewing/splash_potion_water_magma_cream","brewing/splash_potion_water_nether_wart","brewing/splash_potion_water_rabbit_foot","brewing/splash_potion_water_redstone","brewing/splash_potion_water_slime_block","brewing/splash_potion_water_spider_eye","brewing/splash_potion_water_stone","brewing/splash_potion_water_sugar","brewing/splash_potion_weakness_dragon_breath","brewing/splash_potion_weakness_redstone",
  "brewing/splash_potion_weaving_dragon_breath","brewing/splash_potion_wind_charged_dragon_breath","brewing_stand","brick","brick_slab","brick_slab_from_bricks_stonecutting","brick_stairs","brick_stairs_from_bricks_stonecutting","brick_wall","brick_wall_from_bricks_stonecutting","bricks","brown_banner",
  "brown_bed","brown_bundle","brown_candle","brown_carpet","brown_concrete_powder","brown_concrete_slab","brown_concrete_slab_from_brown_concrete_stonecutting","brown_concrete_stairs","brown_concrete_stairs_from_brown_concrete_stonecutting","brown_cushion","brown_dye","brown_glazed_terracotta",
  "brown_harness","brown_shulker_box","brown_stained_glass","brown_stained_glass_pane","brown_stained_glass_pane_from_glass_pane","brown_terracotta","brown_wool_slab","brown_wool_stairs","brush","bucket","bundle","cake",
  "calibrated_sculk_sensor","campfire","candle","carrot_on_a_stick","cartography_table","cauldron","charcoal","cherry_boat","cherry_button","cherry_chest_boat","cherry_door","cherry_fence",
  "cherry_fence_gate","cherry_hanging_sign","cherry_planks","cherry_pressure_plate","cherry_shelf","cherry_sign","cherry_slab","cherry_stairs","cherry_trapdoor","cherry_wood","chest","chest_minecart",
  "chiseled_bookshelf","chiseled_cinnabar","chiseled_cinnabar_from_cinnabar_stonecutting","chiseled_copper","chiseled_copper_from_copper_block_stonecutting","chiseled_copper_from_cut_copper_stonecutting","chiseled_deepslate","chiseled_deepslate_from_cobbled_deepslate_stonecutting","chiseled_deepslate_from_deepslate_stonecutting","chiseled_nether_bricks","chiseled_nether_bricks_from_nether_bricks_stonecutting","chiseled_polished_blackstone",
  "chiseled_polished_blackstone_from_blackstone_stonecutting","chiseled_polished_blackstone_from_polished_blackstone_stonecutting","chiseled_quartz_block","chiseled_quartz_block_from_quartz_block_stonecutting","chiseled_red_sandstone","chiseled_red_sandstone_from_red_sandstone_stonecutting","chiseled_resin_bricks","chiseled_resin_bricks_from_resin_bricks_stonecutting","chiseled_sandstone","chiseled_sandstone_from_sandstone_stonecutting","chiseled_stone_bricks","chiseled_stone_bricks_from_stone_bricks_stonecutting",
  "chiseled_stone_bricks_from_stone_stonecutting","chiseled_sulfur","chiseled_sulfur_from_sulfur_stonecutting","chiseled_tuff","chiseled_tuff_bricks","chiseled_tuff_bricks_from_polished_tuff_stonecutting","chiseled_tuff_bricks_from_tuff_bricks_stonecutting","chiseled_tuff_bricks_from_tuff_stonecutting","chiseled_tuff_from_tuff_stonecutting","cinnabar_brick_slab","cinnabar_brick_slab_from_cinnabar_bricks_stonecutting","cinnabar_brick_slab_from_cinnabar_stonecutting",
  "cinnabar_brick_slab_from_polished_cinnabar_stonecutting","cinnabar_brick_stairs","cinnabar_brick_stairs_from_cinnabar_bricks_stonecutting","cinnabar_brick_stairs_from_cinnabar_stonecutting","cinnabar_brick_stairs_from_polished_cinnabar_stonecutting","cinnabar_brick_wall","cinnabar_brick_wall_from_cinnabar_bricks_stonecutting","cinnabar_brick_wall_from_cinnabar_stonecutting","cinnabar_brick_wall_from_polished_cinnabar_stonecutting","cinnabar_bricks","cinnabar_bricks_from_cinnabar_stonecutting","cinnabar_bricks_from_polished_cinnabar_stonecutting",
  "cinnabar_slab","cinnabar_slab_from_cinnabar_stonecutting","cinnabar_stairs","cinnabar_stairs_from_cinnabar_stonecutting","cinnabar_wall","cinnabar_wall_from_cinnabar_stonecutting","clay","clock","coal","coal_block","coal_from_blasting_coal_ore","coal_from_blasting_deepslate_coal_ore",
  "coal_from_smelting_coal_ore","coal_from_smelting_deepslate_coal_ore","coarse_dirt","coast_armor_trim_smithing_template","coast_armor_trim_smithing_template_smithing_trim","cobbled_deepslate_from_deepslate_stonecutting","cobbled_deepslate_slab","cobbled_deepslate_slab_from_cobbled_deepslate_stonecutting","cobbled_deepslate_slab_from_deepslate_stonecutting","cobbled_deepslate_stairs","cobbled_deepslate_stairs_from_cobbled_deepslate_stonecutting","cobbled_deepslate_stairs_from_deepslate_stonecutting",
  "cobbled_deepslate_wall","cobbled_deepslate_wall_from_cobbled_deepslate_stonecutting","cobbled_deepslate_wall_from_deepslate_stonecutting","cobblestone_from_stone_stonecutting","cobblestone_slab","cobblestone_slab_from_cobblestone_stonecutting","cobblestone_slab_from_stone_stonecutting","cobblestone_stairs","cobblestone_stairs_from_cobblestone_stonecutting","cobblestone_stairs_from_stone_stonecutting","cobblestone_wall","cobblestone_wall_from_cobblestone_stonecutting",
  "cobblestone_wall_from_stone_stonecutting","comparator","compass","composter","conduit","cooked_beef","cooked_beef_from_campfire_cooking","cooked_beef_from_smoking","cooked_chicken","cooked_chicken_from_campfire_cooking","cooked_chicken_from_smoking","cooked_cod",
  "cooked_cod_from_campfire_cooking","cooked_cod_from_smoking","cooked_mutton","cooked_mutton_from_campfire_cooking","cooked_mutton_from_smoking","cooked_porkchop","cooked_porkchop_from_campfire_cooking","cooked_porkchop_from_smoking","cooked_rabbit","cooked_rabbit_from_campfire_cooking","cooked_rabbit_from_smoking","cooked_salmon",
  "cooked_salmon_from_campfire_cooking","cooked_salmon_from_smoking","cookie","copper_axe","copper_bars","copper_block","copper_boots","copper_bulb","copper_chain","copper_chest","copper_chestplate","copper_door",
  "copper_grate","copper_grate_from_copper_block_stonecutting","copper_helmet","copper_hoe","copper_ingot","copper_ingot_from_blasting_copper_ore","copper_ingot_from_blasting_deepslate_copper_ore","copper_ingot_from_blasting_raw_copper","copper_ingot_from_nuggets","copper_ingot_from_smelting_copper_ore","copper_ingot_from_smelting_deepslate_copper_ore","copper_ingot_from_smelting_raw_copper",
  "copper_ingot_from_waxed_copper_block","copper_lantern","copper_leggings","copper_nugget","copper_nugget_from_blasting","copper_nugget_from_smelting","copper_pickaxe","copper_shovel","copper_spear","copper_sword","copper_torch","copper_trapdoor",
  "cracked_deepslate_bricks","cracked_deepslate_tiles","cracked_nether_bricks","cracked_polished_blackstone_bricks","cracked_stone_bricks","crafter","crafting_table","creaking_heart","creeper_banner_pattern","crimson_button","crimson_door","crimson_fence",
  "crimson_fence_gate","crimson_hanging_sign","crimson_hyphae","crimson_planks","crimson_pressure_plate","crimson_shelf","crimson_sign","crimson_slab","crimson_stairs","crimson_trapdoor","crossbow","cut_copper",
  "cut_copper_from_copper_block_stonecutting","cut_copper_slab","cut_copper_slab_from_copper_block_stonecutting","cut_copper_slab_from_cut_copper_stonecutting","cut_copper_stairs","cut_copper_stairs_from_copper_block_stonecutting","cut_copper_stairs_from_cut_copper_stonecutting","cut_red_sandstone","cut_red_sandstone_from_red_sandstone_stonecutting","cut_red_sandstone_slab","cut_red_sandstone_slab_from_cut_red_sandstone_stonecutting","cut_red_sandstone_slab_from_red_sandstone_stonecutting",
  "cut_sandstone","cut_sandstone_from_sandstone_stonecutting","cut_sandstone_slab","cut_sandstone_slab_from_cut_sandstone_stonecutting","cut_sandstone_slab_from_sandstone_stonecutting","cyan_banner","cyan_bed","cyan_bundle","cyan_candle","cyan_carpet","cyan_concrete_powder","cyan_concrete_slab",
  "cyan_concrete_slab_from_cyan_concrete_stonecutting","cyan_concrete_stairs","cyan_concrete_stairs_from_cyan_concrete_stonecutting","cyan_cushion","cyan_dye","cyan_dye_from_pitcher_plant","cyan_glazed_terracotta","cyan_harness","cyan_shulker_box","cyan_stained_glass","cyan_stained_glass_pane","cyan_stained_glass_pane_from_glass_pane",
  "cyan_terracotta","cyan_wool_slab","cyan_wool_stairs","dark_oak_boat","dark_oak_button","dark_oak_chest_boat","dark_oak_door","dark_oak_fence","dark_oak_fence_gate","dark_oak_hanging_sign","dark_oak_planks","dark_oak_pressure_plate",
  "dark_oak_shelf","dark_oak_sign","dark_oak_slab","dark_oak_stairs","dark_oak_trapdoor","dark_oak_wood","dark_prismarine","dark_prismarine_slab","dark_prismarine_slab_from_dark_prismarine_stonecutting","dark_prismarine_stairs","dark_prismarine_stairs_from_dark_prismarine_stonecutting","daylight_detector",
  "decorated_pot","decorated_pot_simple","deepslate","deepslate_brick_slab","deepslate_brick_slab_from_cobbled_deepslate_stonecutting","deepslate_brick_slab_from_deepslate_bricks_stonecutting","deepslate_brick_slab_from_deepslate_stonecutting","deepslate_brick_slab_from_polished_deepslate_stonecutting","deepslate_brick_stairs","deepslate_brick_stairs_from_cobbled_deepslate_stonecutting","deepslate_brick_stairs_from_deepslate_bricks_stonecutting","deepslate_brick_stairs_from_deepslate_stonecutting",
  "deepslate_brick_stairs_from_polished_deepslate_stonecutting","deepslate_brick_wall","deepslate_brick_wall_from_cobbled_deepslate_stonecutting","deepslate_brick_wall_from_deepslate_bricks_stonecutting","deepslate_brick_wall_from_deepslate_stonecutting","deepslate_brick_wall_from_polished_deepslate_stonecutting","deepslate_bricks","deepslate_bricks_from_cobbled_deepslate_stonecutting","deepslate_bricks_from_deepslate_stonecutting","deepslate_bricks_from_polished_deepslate_stonecutting","deepslate_tile_slab","deepslate_tile_slab_from_cobbled_deepslate_stonecutting",
  "deepslate_tile_slab_from_deepslate_bricks_stonecutting","deepslate_tile_slab_from_deepslate_stonecutting","deepslate_tile_slab_from_deepslate_tiles_stonecutting","deepslate_tile_slab_from_polished_deepslate_stonecutting","deepslate_tile_stairs","deepslate_tile_stairs_from_cobbled_deepslate_stonecutting","deepslate_tile_stairs_from_deepslate_bricks_stonecutting","deepslate_tile_stairs_from_deepslate_stonecutting","deepslate_tile_stairs_from_deepslate_tiles_stonecutting","deepslate_tile_stairs_from_polished_deepslate_stonecutting","deepslate_tile_wall","deepslate_tile_wall_from_cobbled_deepslate_stonecutting",
  "deepslate_tile_wall_from_deepslate_bricks_stonecutting","deepslate_tile_wall_from_deepslate_stonecutting","deepslate_tile_wall_from_deepslate_tiles_stonecutting","deepslate_tile_wall_from_polished_deepslate_stonecutting","deepslate_tiles","deepslate_tiles_from_cobbled_deepslate_stonecutting","deepslate_tiles_from_deepslate_bricks_stonecutting","deepslate_tiles_from_deepslate_stonecutting","deepslate_tiles_from_polished_deepslate_stonecutting","detector_rail","diamond","diamond_axe",
  "diamond_block","diamond_boots","diamond_chestplate","diamond_from_blasting_deepslate_diamond_ore","diamond_from_blasting_diamond_ore","diamond_from_smelting_deepslate_diamond_ore","diamond_from_smelting_diamond_ore","diamond_helmet","diamond_hoe","diamond_leggings","diamond_pickaxe","diamond_shovel",
  "diamond_spear","diamond_sword","diorite","diorite_slab","diorite_slab_from_diorite_stonecutting","diorite_stairs","diorite_stairs_from_diorite_stonecutting","diorite_wall","diorite_wall_from_diorite_stonecutting","dispenser","dried_ghast","dried_kelp",
  "dried_kelp_block","dried_kelp_from_campfire_cooking","dried_kelp_from_smelting","dried_kelp_from_smoking","dripstone_block","dropper","dune_armor_trim_smithing_template","dune_armor_trim_smithing_template_smithing_trim","dye_black_bed","dye_black_carpet","dye_black_cushion","dye_black_harness",
  "dye_black_wool","dye_black_wool_slab","dye_black_wool_stairs","dye_blue_bed","dye_blue_carpet","dye_blue_cushion","dye_blue_harness","dye_blue_wool","dye_blue_wool_slab","dye_blue_wool_stairs","dye_brown_bed","dye_brown_carpet",
  "dye_brown_cushion","dye_brown_harness","dye_brown_wool","dye_brown_wool_slab","dye_brown_wool_stairs","dye_cyan_bed","dye_cyan_carpet","dye_cyan_cushion","dye_cyan_harness","dye_cyan_wool","dye_cyan_wool_slab","dye_cyan_wool_stairs",
  "dye_gray_bed","dye_gray_carpet","dye_gray_cushion","dye_gray_harness","dye_gray_wool","dye_gray_wool_slab","dye_gray_wool_stairs","dye_green_bed","dye_green_carpet","dye_green_cushion","dye_green_harness","dye_green_wool",
  "dye_green_wool_slab","dye_green_wool_stairs","dye_light_blue_bed","dye_light_blue_carpet","dye_light_blue_cushion","dye_light_blue_harness","dye_light_blue_wool","dye_light_blue_wool_slab","dye_light_blue_wool_stairs","dye_light_gray_bed","dye_light_gray_carpet","dye_light_gray_cushion",
  "dye_light_gray_harness","dye_light_gray_wool","dye_light_gray_wool_slab","dye_light_gray_wool_stairs","dye_lime_bed","dye_lime_carpet","dye_lime_cushion","dye_lime_harness","dye_lime_wool","dye_lime_wool_slab","dye_lime_wool_stairs","dye_magenta_bed",
  "dye_magenta_carpet","dye_magenta_cushion","dye_magenta_harness","dye_magenta_wool","dye_magenta_wool_slab","dye_magenta_wool_stairs","dye_orange_bed","dye_orange_carpet","dye_orange_cushion","dye_orange_harness","dye_orange_wool","dye_orange_wool_slab",
  "dye_orange_wool_stairs","dye_pink_bed","dye_pink_carpet","dye_pink_cushion","dye_pink_harness","dye_pink_wool","dye_pink_wool_slab","dye_pink_wool_stairs","dye_purple_bed","dye_purple_carpet","dye_purple_cushion","dye_purple_harness",
  "dye_purple_wool","dye_purple_wool_slab","dye_purple_wool_stairs","dye_red_bed","dye_red_carpet","dye_red_cushion","dye_red_harness","dye_red_wool","dye_red_wool_slab","dye_red_wool_stairs","dye_white_bed","dye_white_carpet",
  "dye_white_cushion","dye_white_harness","dye_white_wool","dye_white_wool_slab","dye_white_wool_stairs","dye_yellow_bed","dye_yellow_carpet","dye_yellow_cushion","dye_yellow_harness","dye_yellow_wool","dye_yellow_wool_slab","dye_yellow_wool_stairs",
  "emerald","emerald_block","emerald_from_blasting_deepslate_emerald_ore","emerald_from_blasting_emerald_ore","emerald_from_smelting_deepslate_emerald_ore","emerald_from_smelting_emerald_ore","enchanting_table","end_crystal","end_rod","end_stone_brick_slab","end_stone_brick_slab_from_end_stone_bricks_stonecutting","end_stone_brick_slab_from_end_stone_stonecutting",
  "end_stone_brick_stairs","end_stone_brick_stairs_from_end_stone_bricks_stonecutting","end_stone_brick_stairs_from_end_stone_stonecutting","end_stone_brick_wall","end_stone_brick_wall_from_end_stone_bricks_stonecutting","end_stone_brick_wall_from_end_stone_stonecutting","end_stone_bricks","end_stone_bricks_from_end_stone_stonecutting","ender_chest","ender_eye","exposed_chiseled_copper","exposed_chiseled_copper_from_exposed_copper_stonecutting",
  "exposed_chiseled_copper_from_exposed_cut_copper_stonecutting","exposed_copper_bulb","exposed_copper_grate","exposed_copper_grate_from_exposed_copper_stonecutting","exposed_cut_copper","exposed_cut_copper_from_exposed_copper_stonecutting","exposed_cut_copper_slab","exposed_cut_copper_slab_from_exposed_copper_stonecutting","exposed_cut_copper_slab_from_exposed_cut_copper_stonecutting","exposed_cut_copper_stairs","exposed_cut_copper_stairs_from_exposed_copper_stonecutting","exposed_cut_copper_stairs_from_exposed_cut_copper_stonecutting",
  "eye_armor_trim_smithing_template","eye_armor_trim_smithing_template_smithing_trim","fermented_spider_eye","field_masoned_banner_pattern","fire_charge","firework_rocket_simple","fishing_rod","fletching_table","flint_and_steel","flow_armor_trim_smithing_template","flow_armor_trim_smithing_template_smithing_trim","flower_banner_pattern",
  "flower_pot","furnace","furnace_minecart","glass","glass_bottle","glass_pane","glistering_melon_slice","glow_item_frame","glowstone","gold_block","gold_ingot_from_blasting_deepslate_gold_ore","gold_ingot_from_blasting_gold_ore",
  "gold_ingot_from_blasting_nether_gold_ore","gold_ingot_from_blasting_raw_gold","gold_ingot_from_gold_block","gold_ingot_from_nuggets","gold_ingot_from_smelting_deepslate_gold_ore","gold_ingot_from_smelting_gold_ore","gold_ingot_from_smelting_nether_gold_ore","gold_ingot_from_smelting_raw_gold","gold_nugget","gold_nugget_from_blasting","gold_nugget_from_smelting","golden_apple",
  "golden_axe","golden_boots","golden_carrot","golden_chestplate","golden_dandelion","golden_helmet","golden_hoe","golden_leggings","golden_pickaxe","golden_shovel","golden_spear","golden_sword",
  "granite","granite_slab","granite_slab_from_granite_stonecutting","granite_stairs","granite_stairs_from_granite_stonecutting","granite_wall","granite_wall_from_granite_stonecutting","gray_banner","gray_bed","gray_bundle","gray_candle","gray_carpet",
  "gray_concrete_powder","gray_concrete_slab","gray_concrete_slab_from_gray_concrete_stonecutting","gray_concrete_stairs","gray_concrete_stairs_from_gray_concrete_stonecutting","gray_cushion","gray_dye","gray_dye_from_closed_eyeblossom","gray_glazed_terracotta","gray_harness","gray_shulker_box","gray_stained_glass",
  "gray_stained_glass_pane","gray_stained_glass_pane_from_glass_pane","gray_terracotta","gray_wool_slab","gray_wool_stairs","green_banner","green_bed","green_bundle","green_candle","green_carpet","green_concrete_powder","green_concrete_slab",
  "green_concrete_slab_from_green_concrete_stonecutting","green_concrete_stairs","green_concrete_stairs_from_green_concrete_stonecutting","green_cushion","green_dye","green_glazed_terracotta","green_harness","green_shulker_box","green_stained_glass","green_stained_glass_pane","green_stained_glass_pane_from_glass_pane","green_terracotta",
  "green_wool_slab","green_wool_stairs","grindstone","hay_block","heavy_weighted_pressure_plate","honey_block","honey_bottle","honeycomb_block","hopper","hopper_minecart","host_armor_trim_smithing_template","host_armor_trim_smithing_template_smithing_trim",
  "iron_axe","iron_bars","iron_block","iron_boots","iron_chain","iron_chestplate","iron_door","iron_helmet","iron_hoe","iron_ingot_from_blasting_deepslate_iron_ore","iron_ingot_from_blasting_iron_ore","iron_ingot_from_blasting_raw_iron",
  "iron_ingot_from_iron_block","iron_ingot_from_nuggets","iron_ingot_from_smelting_deepslate_iron_ore","iron_ingot_from_smelting_iron_ore","iron_ingot_from_smelting_raw_iron","iron_leggings","iron_nugget","iron_nugget_from_blasting","iron_nugget_from_smelting","iron_pickaxe","iron_shovel","iron_spear",
  "iron_sword","iron_trapdoor","item_frame","jack_o_lantern","jukebox","jungle_boat","jungle_button","jungle_chest_boat","jungle_door","jungle_fence","jungle_fence_gate","jungle_hanging_sign",
  "jungle_planks","jungle_pressure_plate","jungle_shelf","jungle_sign","jungle_slab","jungle_stairs","jungle_trapdoor","jungle_wood","ladder","lantern","lapis_block","lapis_lazuli",
  "lapis_lazuli_from_blasting_deepslate_lapis_ore","lapis_lazuli_from_blasting_lapis_ore","lapis_lazuli_from_smelting_deepslate_lapis_ore","lapis_lazuli_from_smelting_lapis_ore","lead","leaf_litter","leather","leather_boots","leather_boots_dyed","leather_chestplate","leather_chestplate_dyed","leather_helmet",
  "leather_helmet_dyed","leather_horse_armor","leather_horse_armor_dyed","leather_leggings","leather_leggings_dyed","lectern","lever","light_blue_banner","light_blue_bed","light_blue_bundle","light_blue_candle","light_blue_carpet",
  "light_blue_concrete_powder","light_blue_concrete_slab","light_blue_concrete_slab_from_light_blue_concrete_stonecutting","light_blue_concrete_stairs","light_blue_concrete_stairs_from_light_blue_concrete_stonecutting","light_blue_cushion","light_blue_dye_from_blue_orchid","light_blue_dye_from_blue_white_dye","light_blue_glazed_terracotta","light_blue_harness","light_blue_shulker_box","light_blue_stained_glass",
  "light_blue_stained_glass_pane","light_blue_stained_glass_pane_from_glass_pane","light_blue_terracotta","light_blue_wool_slab","light_blue_wool_stairs","light_gray_banner","light_gray_bed","light_gray_bundle","light_gray_candle","light_gray_carpet","light_gray_concrete_powder","light_gray_concrete_slab",
  "light_gray_concrete_slab_from_light_gray_concrete_stonecutting","light_gray_concrete_stairs","light_gray_concrete_stairs_from_light_gray_concrete_stonecutting","light_gray_cushion","light_gray_dye_from_azure_bluet","light_gray_dye_from_black_white_dye","light_gray_dye_from_gray_white_dye","light_gray_dye_from_oxeye_daisy","light_gray_dye_from_white_tulip","light_gray_glazed_terracotta","light_gray_harness","light_gray_shulker_box",
  "light_gray_stained_glass","light_gray_stained_glass_pane","light_gray_stained_glass_pane_from_glass_pane","light_gray_terracotta","light_gray_wool_slab","light_gray_wool_stairs","light_weighted_pressure_plate","lightning_rod","lime_banner","lime_bed","lime_bundle","lime_candle",
  "lime_carpet","lime_concrete_powder","lime_concrete_slab","lime_concrete_slab_from_lime_concrete_stonecutting","lime_concrete_stairs","lime_concrete_stairs_from_lime_concrete_stonecutting","lime_cushion","lime_dye","lime_dye_from_smelting","lime_glazed_terracotta","lime_harness","lime_shulker_box",
  "lime_stained_glass","lime_stained_glass_pane","lime_stained_glass_pane_from_glass_pane","lime_terracotta","lime_wool_slab","lime_wool_stairs","lodestone","loom","mace","magenta_banner","magenta_bed","magenta_bundle",
  "magenta_candle","magenta_carpet","magenta_concrete_powder","magenta_concrete_slab","magenta_concrete_slab_from_magenta_concrete_stonecutting","magenta_concrete_stairs","magenta_concrete_stairs_from_magenta_concrete_stonecutting","magenta_cushion","magenta_dye_from_allium","magenta_dye_from_blue_red_pink","magenta_dye_from_blue_red_white_dye","magenta_dye_from_lilac",
  "magenta_dye_from_purple_and_pink","magenta_glazed_terracotta","magenta_harness","magenta_shulker_box","magenta_stained_glass","magenta_stained_glass_pane","magenta_stained_glass_pane_from_glass_pane","magenta_terracotta","magenta_wool_slab","magenta_wool_stairs","magma_block","magma_cream",
  "mangrove_boat","mangrove_button","mangrove_chest_boat","mangrove_door","mangrove_fence","mangrove_fence_gate","mangrove_hanging_sign","mangrove_planks","mangrove_pressure_plate","mangrove_shelf","mangrove_sign","mangrove_slab",
  "mangrove_stairs","mangrove_trapdoor","mangrove_wood","map","map_cloning","melon","melon_seeds","minecart","mojang_banner_pattern","moss_carpet","mossy_cobblestone_from_moss_block","mossy_cobblestone_from_vine",
  "mossy_cobblestone_slab","mossy_cobblestone_slab_from_mossy_cobblestone_stonecutting","mossy_cobblestone_stairs","mossy_cobblestone_stairs_from_mossy_cobblestone_stonecutting","mossy_cobblestone_wall","mossy_cobblestone_wall_from_mossy_cobblestone_stonecutting","mossy_stone_brick_slab","mossy_stone_brick_slab_from_mossy_stone_bricks_stonecutting","mossy_stone_brick_stairs","mossy_stone_brick_stairs_from_mossy_stone_bricks_stonecutting","mossy_stone_brick_wall","mossy_stone_brick_wall_from_mossy_stone_bricks_stonecutting",
  "mossy_stone_bricks_from_moss_block","mossy_stone_bricks_from_vine","mud_brick_slab","mud_brick_slab_from_mud_bricks_stonecutting","mud_brick_stairs","mud_brick_stairs_from_mud_bricks_stonecutting","mud_brick_wall","mud_brick_wall_from_mud_bricks_stonecutting","mud_bricks","muddy_mangrove_roots","mushroom_stew","music_disc_5",
  "name_tag","nether_brick","nether_brick_fence","nether_brick_slab","nether_brick_slab_from_nether_bricks_stonecutting","nether_brick_stairs","nether_brick_stairs_from_nether_bricks_stonecutting","nether_brick_wall","nether_brick_wall_from_nether_bricks_stonecutting","nether_bricks","nether_wart_block","netherite_axe_smithing",
  "netherite_block","netherite_boots_smithing","netherite_chestplate_smithing","netherite_helmet_smithing","netherite_hoe_smithing","netherite_horse_armor_smithing","netherite_ingot","netherite_ingot_from_netherite_block","netherite_leggings_smithing","netherite_nautilus_armor_smithing","netherite_pickaxe_smithing","netherite_scrap",
  "netherite_scrap_from_blasting","netherite_shovel_smithing","netherite_spear_smithing","netherite_sword_smithing","netherite_upgrade_smithing_template","note_block","oak_boat","oak_button","oak_chest_boat","oak_door","oak_fence","oak_fence_gate",
  "oak_hanging_sign","oak_planks","oak_pressure_plate","oak_shelf","oak_sign","oak_slab","oak_stairs","oak_trapdoor","oak_wood","observer","orange_banner","orange_bed",
  "orange_bundle","orange_candle","orange_carpet","orange_concrete_powder","orange_concrete_slab","orange_concrete_slab_from_orange_concrete_stonecutting","orange_concrete_stairs","orange_concrete_stairs_from_orange_concrete_stonecutting","orange_cushion","orange_dye_from_open_eyeblossom","orange_dye_from_orange_tulip","orange_dye_from_red_yellow",
  "orange_dye_from_torchflower","orange_glazed_terracotta","orange_harness","orange_shulker_box","orange_stained_glass","orange_stained_glass_pane","orange_stained_glass_pane_from_glass_pane","orange_terracotta","orange_wool_slab","orange_wool_stairs","oxidized_chiseled_copper","oxidized_chiseled_copper_from_oxidized_copper_stonecutting",
  "oxidized_chiseled_copper_from_oxidized_cut_copper_stonecutting","oxidized_copper_bulb","oxidized_copper_grate","oxidized_copper_grate_from_oxidized_copper_stonecutting","oxidized_cut_copper","oxidized_cut_copper_from_oxidized_copper_stonecutting","oxidized_cut_copper_slab","oxidized_cut_copper_slab_from_oxidized_copper_stonecutting","oxidized_cut_copper_slab_from_oxidized_cut_copper_stonecutting","oxidized_cut_copper_stairs","oxidized_cut_copper_stairs_from_oxidized_copper_stonecutting","oxidized_cut_copper_stairs_from_oxidized_cut_copper_stonecutting",
  "packed_ice","packed_mud","painting","pale_moss_carpet","pale_oak_boat","pale_oak_button","pale_oak_chest_boat","pale_oak_door","pale_oak_fence","pale_oak_fence_gate","pale_oak_hanging_sign","pale_oak_planks",
  "pale_oak_pressure_plate","pale_oak_shelf","pale_oak_sign","pale_oak_slab","pale_oak_stairs","pale_oak_trapdoor","pale_oak_wood","paper","pink_banner","pink_bed","pink_bundle","pink_candle",
  "pink_carpet","pink_concrete_powder","pink_concrete_slab","pink_concrete_slab_from_pink_concrete_stonecutting","pink_concrete_stairs","pink_concrete_stairs_from_pink_concrete_stonecutting","pink_cushion","pink_dye_from_cactus_flower","pink_dye_from_peony","pink_dye_from_pink_petals","pink_dye_from_pink_tulip","pink_dye_from_red_white_dye",
  "pink_glazed_terracotta","pink_harness","pink_shulker_box","pink_stained_glass","pink_stained_glass_pane","pink_stained_glass_pane_from_glass_pane","pink_terracotta","pink_wool_slab","pink_wool_stairs","piston","polished_andesite","polished_andesite_from_andesite_stonecutting",
  "polished_andesite_slab","polished_andesite_slab_from_andesite_stonecutting","polished_andesite_slab_from_polished_andesite_stonecutting","polished_andesite_stairs","polished_andesite_stairs_from_andesite_stonecutting","polished_andesite_stairs_from_polished_andesite_stonecutting","polished_basalt","polished_basalt_from_basalt_stonecutting","polished_blackstone","polished_blackstone_brick_slab","polished_blackstone_brick_slab_from_blackstone_stonecutting","polished_blackstone_brick_slab_from_polished_blackstone_bricks_stonecutting",
  "polished_blackstone_brick_slab_from_polished_blackstone_stonecutting","polished_blackstone_brick_stairs","polished_blackstone_brick_stairs_from_blackstone_stonecutting","polished_blackstone_brick_stairs_from_polished_blackstone_bricks_stonecutting","polished_blackstone_brick_stairs_from_polished_blackstone_stonecutting","polished_blackstone_brick_wall","polished_blackstone_brick_wall_from_blackstone_stonecutting","polished_blackstone_brick_wall_from_polished_blackstone_bricks_stonecutting","polished_blackstone_brick_wall_from_polished_blackstone_stonecutting","polished_blackstone_bricks","polished_blackstone_bricks_from_blackstone_stonecutting","polished_blackstone_bricks_from_polished_blackstone_stonecutting",
  "polished_blackstone_button","polished_blackstone_from_blackstone_stonecutting","polished_blackstone_pressure_plate","polished_blackstone_slab","polished_blackstone_slab_from_blackstone_stonecutting","polished_blackstone_slab_from_polished_blackstone_stonecutting","polished_blackstone_stairs","polished_blackstone_stairs_from_blackstone_stonecutting","polished_blackstone_stairs_from_polished_blackstone_stonecutting","polished_blackstone_wall","polished_blackstone_wall_from_blackstone_stonecutting","polished_blackstone_wall_from_polished_blackstone_stonecutting",
  "polished_cinnabar","polished_cinnabar_from_cinnabar_stonecutting","polished_cinnabar_slab","polished_cinnabar_slab_from_cinnabar_stonecutting","polished_cinnabar_slab_from_polished_cinnabar_stonecutting","polished_cinnabar_stairs","polished_cinnabar_stairs_from_cinnabar_stonecutting","polished_cinnabar_stairs_from_polished_cinnabar_stonecutting","polished_cinnabar_wall","polished_cinnabar_wall_from_cinnabar_stonecutting","polished_cinnabar_wall_from_polished_cinnabar_stonecutting","polished_deepslate",
  "polished_deepslate_from_cobbled_deepslate_stonecutting","polished_deepslate_from_deepslate_stonecutting","polished_deepslate_slab","polished_deepslate_slab_from_cobbled_deepslate_stonecutting","polished_deepslate_slab_from_deepslate_stonecutting","polished_deepslate_slab_from_polished_deepslate_stonecutting","polished_deepslate_stairs","polished_deepslate_stairs_from_cobbled_deepslate_stonecutting","polished_deepslate_stairs_from_deepslate_stonecutting","polished_deepslate_stairs_from_polished_deepslate_stonecutting","polished_deepslate_wall","polished_deepslate_wall_from_cobbled_deepslate_stonecutting",
  "polished_deepslate_wall_from_deepslate_stonecutting","polished_deepslate_wall_from_polished_deepslate_stonecutting","polished_diorite","polished_diorite_from_diorite_stonecutting","polished_diorite_slab","polished_diorite_slab_from_diorite_stonecutting","polished_diorite_slab_from_polished_diorite_stonecutting","polished_diorite_stairs","polished_diorite_stairs_from_diorite_stonecutting","polished_diorite_stairs_from_polished_diorite_stonecutting","polished_granite","polished_granite_from_granite_stonecutting",
  "polished_granite_slab","polished_granite_slab_from_granite_stonecutting","polished_granite_slab_from_polished_granite_stonecutting","polished_granite_stairs","polished_granite_stairs_from_granite_stonecutting","polished_granite_stairs_from_polished_granite_stonecutting","polished_sulfur","polished_sulfur_from_sulfur_stonecutting","polished_sulfur_slab","polished_sulfur_slab_from_polished_sulfur_stonecutting","polished_sulfur_slab_from_sulfur_stonecutting","polished_sulfur_stairs",
  "polished_sulfur_stairs_from_polished_sulfur_stonecutting","polished_sulfur_stairs_from_sulfur_stonecutting","polished_sulfur_wall","polished_sulfur_wall_from_polished_sulfur_stonecutting","polished_sulfur_wall_from_sulfur_stonecutting","polished_tuff","polished_tuff_from_tuff_stonecutting","polished_tuff_slab","polished_tuff_slab_from_polished_tuff_stonecutting","polished_tuff_slab_from_tuff_stonecutting","polished_tuff_stairs","polished_tuff_stairs_from_polished_tuff_stonecutting",
  "polished_tuff_stairs_from_tuff_stonecutting","polished_tuff_wall","polished_tuff_wall_from_polished_tuff_stonecutting","polished_tuff_wall_from_tuff_stonecutting","poplar_boat","poplar_button","poplar_chest_boat","poplar_door","poplar_fence","poplar_fence_gate","poplar_hanging_sign","poplar_planks",
  "poplar_pressure_plate","poplar_shelf","poplar_sign","poplar_slab","poplar_stairs","poplar_trapdoor","poplar_wood","popped_chorus_fruit","potent_sulfur","powered_rail","prismarine","prismarine_brick_slab",
  "prismarine_brick_slab_from_prismarine_bricks_stonecutting","prismarine_brick_stairs","prismarine_brick_stairs_from_prismarine_bricks_stonecutting","prismarine_bricks","prismarine_slab","prismarine_slab_from_prismarine_stonecutting","prismarine_stairs","prismarine_stairs_from_prismarine_stonecutting","prismarine_wall","prismarine_wall_from_prismarine_stonecutting","pumpkin_pie","pumpkin_seeds",
  "purple_banner","purple_bed","purple_bundle","purple_candle","purple_carpet","purple_concrete_powder","purple_concrete_slab","purple_concrete_slab_from_purple_concrete_stonecutting","purple_concrete_stairs","purple_concrete_stairs_from_purple_concrete_stonecutting","purple_cushion","purple_dye",
  "purple_glazed_terracotta","purple_harness","purple_shulker_box","purple_stained_glass","purple_stained_glass_pane","purple_stained_glass_pane_from_glass_pane","purple_terracotta","purple_wool_slab","purple_wool_stairs","purpur_block","purpur_pillar","purpur_pillar_from_purpur_block_stonecutting",
  "purpur_slab","purpur_slab_from_purpur_block_stonecutting","purpur_stairs","purpur_stairs_from_purpur_block_stonecutting","quartz","quartz_block","quartz_bricks","quartz_bricks_from_quartz_block_stonecutting","quartz_from_blasting","quartz_pillar","quartz_pillar_from_quartz_block_stonecutting","quartz_slab",
  "quartz_slab_from_quartz_block_stonecutting","quartz_stairs","quartz_stairs_from_quartz_block_stonecutting","rabbit_stew_from_brown_mushroom","rabbit_stew_from_red_mushroom","rabbit_stew_from_shelf_mushroom","rail","raiser_armor_trim_smithing_template","raiser_armor_trim_smithing_template_smithing_trim","raw_copper","raw_copper_block","raw_gold",
  "raw_gold_block","raw_iron","raw_iron_block","recovery_compass","red_banner","red_bed","red_bundle","red_candle","red_carpet","red_concrete_powder","red_concrete_slab","red_concrete_slab_from_red_concrete_stonecutting",
  "red_concrete_stairs","red_concrete_stairs_from_red_concrete_stonecutting","red_cushion","red_dye_from_beetroot","red_dye_from_poppy","red_dye_from_rose_bush","red_dye_from_tulip","red_glazed_terracotta","red_harness","red_nether_brick_slab","red_nether_brick_slab_from_red_nether_bricks_stonecutting","red_nether_brick_stairs",
  "red_nether_brick_stairs_from_red_nether_bricks_stonecutting","red_nether_brick_wall","red_nether_brick_wall_from_red_nether_bricks_stonecutting","red_nether_bricks","red_sandstone","red_sandstone_slab","red_sandstone_slab_from_red_sandstone_stonecutting","red_sandstone_stairs","red_sandstone_stairs_from_red_sandstone_stonecutting","red_sandstone_wall","red_sandstone_wall_from_red_sandstone_stonecutting","red_shulker_box",
  "red_stained_glass","red_stained_glass_pane","red_stained_glass_pane_from_glass_pane","red_terracotta","red_wool_slab","red_wool_stairs","redstone","redstone_block","redstone_from_blasting_deepslate_redstone_ore","redstone_from_blasting_redstone_ore","redstone_from_smelting_deepslate_redstone_ore","redstone_from_smelting_redstone_ore",
  "redstone_lamp","redstone_torch","repeater","resin_block","resin_brick","resin_brick_slab","resin_brick_slab_from_resin_bricks_stonecutting","resin_brick_stairs","resin_brick_stairs_from_resin_bricks_stonecutting","resin_brick_wall","resin_brick_wall_from_resin_bricks_stonecutting","resin_bricks",
  "resin_clump","respawn_anchor","rib_armor_trim_smithing_template","rib_armor_trim_smithing_template_smithing_trim","saddle","sandstone","sandstone_slab","sandstone_slab_from_sandstone_stonecutting","sandstone_stairs","sandstone_stairs_from_sandstone_stonecutting","sandstone_wall","sandstone_wall_from_sandstone_stonecutting",
  "scaffolding","sea_lantern","sentry_armor_trim_smithing_template","sentry_armor_trim_smithing_template_smithing_trim","shaper_armor_trim_smithing_template","shaper_armor_trim_smithing_template_smithing_trim","shears","shield","shulker_box","silence_armor_trim_smithing_template","silence_armor_trim_smithing_template_smithing_trim","skull_banner_pattern",
  "slime_ball","slime_block","smithing_table","smoker","smooth_basalt","smooth_quartz","smooth_quartz_slab","smooth_quartz_slab_from_smooth_quartz_stonecutting","smooth_quartz_stairs","smooth_quartz_stairs_from_smooth_quartz_stonecutting","smooth_red_sandstone","smooth_red_sandstone_slab",
  "smooth_red_sandstone_slab_from_smooth_red_sandstone_stonecutting","smooth_red_sandstone_stairs","smooth_red_sandstone_stairs_from_smooth_red_sandstone_stonecutting","smooth_sandstone","smooth_sandstone_slab","smooth_sandstone_slab_from_smooth_sandstone_stonecutting","smooth_sandstone_stairs","smooth_sandstone_stairs_from_smooth_sandstone_stonecutting","smooth_stone","smooth_stone_slab","smooth_stone_slab_from_smooth_stone_stonecutting","snout_armor_trim_smithing_template",
  "snout_armor_trim_smithing_template_smithing_trim","snow","snow_block","soul_campfire","soul_lantern","soul_torch","spectral_arrow","spire_armor_trim_smithing_template","spire_armor_trim_smithing_template_smithing_trim","sponge","spruce_boat","spruce_button",
  "spruce_chest_boat","spruce_door","spruce_fence","spruce_fence_gate","spruce_hanging_sign","spruce_planks","spruce_pressure_plate","spruce_shelf","spruce_sign","spruce_slab","spruce_stairs","spruce_trapdoor",
  "spruce_wood","spyglass","stick","stick_from_bamboo_item","sticky_piston","stone","stone_axe","stone_brick_slab","stone_brick_slab_from_stone_bricks_stonecutting","stone_brick_slab_from_stone_stonecutting","stone_brick_stairs","stone_brick_stairs_from_stone_bricks_stonecutting",
  "stone_brick_stairs_from_stone_stonecutting","stone_brick_wall","stone_brick_wall_from_stone_bricks_stonecutting","stone_brick_wall_from_stone_stonecutting","stone_bricks","stone_bricks_from_stone_stonecutting","stone_button","stone_hoe","stone_pickaxe","stone_pressure_plate","stone_shovel","stone_slab",
  "stone_slab_from_stone_stonecutting","stone_spear","stone_stairs","stone_stairs_from_stone_stonecutting","stone_sword","stonecutter","straw_bed","stripped_acacia_wood","stripped_birch_wood","stripped_cherry_wood","stripped_crimson_hyphae","stripped_dark_oak_wood",
  "stripped_jungle_wood","stripped_mangrove_wood","stripped_oak_wood","stripped_pale_oak_wood","stripped_poplar_wood","stripped_spruce_wood","stripped_warped_hyphae","sugar_from_honey_bottle","sugar_from_sugar_cane","sulfur_brick_slab","sulfur_brick_slab_from_polished_sulfur_stonecutting","sulfur_brick_slab_from_sulfur_bricks_stonecutting",
  "sulfur_brick_slab_from_sulfur_stonecutting","sulfur_brick_stairs","sulfur_brick_stairs_from_polished_sulfur_stonecutting","sulfur_brick_stairs_from_sulfur_bricks_stonecutting","sulfur_brick_stairs_from_sulfur_stonecutting","sulfur_brick_wall","sulfur_brick_wall_from_polished_sulfur_stonecutting","sulfur_brick_wall_from_sulfur_bricks_stonecutting","sulfur_brick_wall_from_sulfur_stonecutting","sulfur_bricks","sulfur_bricks_from_polished_sulfur_stonecutting","sulfur_bricks_from_sulfur_stonecutting",
  "sulfur_from_sulfur_spikes","sulfur_slab","sulfur_slab_from_sulfur_stonecutting","sulfur_stairs","sulfur_stairs_from_sulfur_stonecutting","sulfur_wall","sulfur_wall_from_sulfur_stonecutting","suspicious_stew_from_allium","suspicious_stew_from_azure_bluet","suspicious_stew_from_blue_orchid","suspicious_stew_from_closed_eyeblossom","suspicious_stew_from_cornflower",
  "suspicious_stew_from_dandelion","suspicious_stew_from_golden_dandelion","suspicious_stew_from_lily_of_the_valley","suspicious_stew_from_open_eyeblossom","suspicious_stew_from_orange_tulip","suspicious_stew_from_oxeye_daisy","suspicious_stew_from_pink_tulip","suspicious_stew_from_poppy","suspicious_stew_from_red_tulip","suspicious_stew_from_torchflower","suspicious_stew_from_white_tulip","suspicious_stew_from_wither_rose",
  "target","terracotta","tide_armor_trim_smithing_template","tide_armor_trim_smithing_template_smithing_trim","tinted_glass","tipped_arrow","tnt","tnt_minecart","torch","trapped_chest","tripwire_hook","tuff_brick_slab",
  "tuff_brick_slab_from_polished_tuff_stonecutting","tuff_brick_slab_from_tuff_bricks_stonecutting","tuff_brick_slab_from_tuff_stonecutting","tuff_brick_stairs","tuff_brick_stairs_from_polished_tuff_stonecutting","tuff_brick_stairs_from_tuff_bricks_stonecutting","tuff_brick_stairs_from_tuff_stonecutting","tuff_brick_wall","tuff_brick_wall_from_polished_tuff_stonecutting","tuff_brick_wall_from_tuff_bricks_stonecutting","tuff_brick_wall_from_tuff_stonecutting","tuff_bricks",
  "tuff_bricks_from_polished_tuff_stonecutting","tuff_bricks_from_tuff_stonecutting","tuff_slab","tuff_slab_from_tuff_stonecutting","tuff_stairs","tuff_stairs_from_tuff_stonecutting","tuff_wall","tuff_wall_from_tuff_stonecutting","turtle_helmet","vex_armor_trim_smithing_template","vex_armor_trim_smithing_template_smithing_trim","ward_armor_trim_smithing_template",
  "ward_armor_trim_smithing_template_smithing_trim","warped_button","warped_door","warped_fence","warped_fence_gate","warped_fungus_on_a_stick","warped_hanging_sign","warped_hyphae","warped_planks","warped_pressure_plate","warped_shelf","warped_sign",
  "warped_slab","warped_stairs","warped_trapdoor","waxed_chiseled_copper","waxed_chiseled_copper_from_honeycomb","waxed_chiseled_copper_from_waxed_copper_block_stonecutting","waxed_chiseled_copper_from_waxed_cut_copper_stonecutting","waxed_copper_bars_from_honeycomb","waxed_copper_block_from_honeycomb","waxed_copper_bulb","waxed_copper_bulb_from_honeycomb","waxed_copper_chain_from_honeycomb",
  "waxed_copper_chest_from_honeycomb","waxed_copper_door_from_honeycomb","waxed_copper_golem_statue_from_honeycomb","waxed_copper_grate","waxed_copper_grate_from_honeycomb","waxed_copper_grate_from_waxed_copper_block_stonecutting","waxed_copper_lantern_from_honeycomb","waxed_copper_trapdoor_from_honeycomb","waxed_cut_copper","waxed_cut_copper_from_honeycomb","waxed_cut_copper_from_waxed_copper_block_stonecutting","waxed_cut_copper_slab",
  "waxed_cut_copper_slab_from_honeycomb","waxed_cut_copper_slab_from_waxed_copper_block_stonecutting","waxed_cut_copper_slab_from_waxed_cut_copper_stonecutting","waxed_cut_copper_stairs","waxed_cut_copper_stairs_from_honeycomb","waxed_cut_copper_stairs_from_waxed_copper_block_stonecutting","waxed_cut_copper_stairs_from_waxed_cut_copper_stonecutting","waxed_exposed_chiseled_copper","waxed_exposed_chiseled_copper_from_honeycomb","waxed_exposed_chiseled_copper_from_waxed_exposed_copper_stonecutting","waxed_exposed_chiseled_copper_from_waxed_exposed_cut_copper_stonecutting","waxed_exposed_copper_bars_from_honeycomb",
  "waxed_exposed_copper_bulb","waxed_exposed_copper_bulb_from_honeycomb","waxed_exposed_copper_chain_from_honeycomb","waxed_exposed_copper_chest_from_honeycomb","waxed_exposed_copper_door_from_honeycomb","waxed_exposed_copper_from_honeycomb","waxed_exposed_copper_golem_statue_from_honeycomb","waxed_exposed_copper_grate","waxed_exposed_copper_grate_from_honeycomb","waxed_exposed_copper_grate_from_waxed_exposed_copper_stonecutting","waxed_exposed_copper_lantern_from_honeycomb","waxed_exposed_copper_trapdoor_from_honeycomb",
  "waxed_exposed_cut_copper","waxed_exposed_cut_copper_from_honeycomb","waxed_exposed_cut_copper_from_waxed_exposed_copper_stonecutting","waxed_exposed_cut_copper_slab","waxed_exposed_cut_copper_slab_from_honeycomb","waxed_exposed_cut_copper_slab_from_waxed_exposed_copper_stonecutting","waxed_exposed_cut_copper_slab_from_waxed_exposed_cut_copper_stonecutting","waxed_exposed_cut_copper_stairs","waxed_exposed_cut_copper_stairs_from_honeycomb","waxed_exposed_cut_copper_stairs_from_waxed_exposed_copper_stonecutting","waxed_exposed_cut_copper_stairs_from_waxed_exposed_cut_copper_stonecutting","waxed_exposed_lightning_rod_from_honeycomb",
  "waxed_lightning_rod_from_honeycomb","waxed_oxidized_chiseled_copper","waxed_oxidized_chiseled_copper_from_honeycomb","waxed_oxidized_chiseled_copper_from_waxed_oxidized_copper_stonecutting","waxed_oxidized_chiseled_copper_from_waxed_oxidized_cut_copper_stonecutting","waxed_oxidized_copper_bars_from_honeycomb","waxed_oxidized_copper_bulb","waxed_oxidized_copper_bulb_from_honeycomb","waxed_oxidized_copper_chain_from_honeycomb","waxed_oxidized_copper_chest_from_honeycomb","waxed_oxidized_copper_door_from_honeycomb","waxed_oxidized_copper_from_honeycomb",
  "waxed_oxidized_copper_golem_statue_from_honeycomb","waxed_oxidized_copper_grate","waxed_oxidized_copper_grate_from_honeycomb","waxed_oxidized_copper_grate_from_waxed_oxidized_copper_stonecutting","waxed_oxidized_copper_lantern_from_honeycomb","waxed_oxidized_copper_trapdoor_from_honeycomb","waxed_oxidized_cut_copper","waxed_oxidized_cut_copper_from_honeycomb","waxed_oxidized_cut_copper_from_waxed_oxidized_copper_stonecutting","waxed_oxidized_cut_copper_slab","waxed_oxidized_cut_copper_slab_from_honeycomb","waxed_oxidized_cut_copper_slab_from_waxed_oxidized_copper_stonecutting",
  "waxed_oxidized_cut_copper_slab_from_waxed_oxidized_cut_copper_stonecutting","waxed_oxidized_cut_copper_stairs","waxed_oxidized_cut_copper_stairs_from_honeycomb","waxed_oxidized_cut_copper_stairs_from_waxed_oxidized_copper_stonecutting","waxed_oxidized_cut_copper_stairs_from_waxed_oxidized_cut_copper_stonecutting","waxed_oxidized_lightning_rod_from_honeycomb","waxed_weathered_chiseled_copper","waxed_weathered_chiseled_copper_from_honeycomb","waxed_weathered_chiseled_copper_from_waxed_weathered_copper_stonecutting","waxed_weathered_chiseled_copper_from_waxed_weathered_cut_copper_stonecutting","waxed_weathered_copper_bars_from_honeycomb","waxed_weathered_copper_bulb",
  "waxed_weathered_copper_bulb_from_honeycomb","waxed_weathered_copper_chain_from_honeycomb","waxed_weathered_copper_chest_from_honeycomb","waxed_weathered_copper_door_from_honeycomb","waxed_weathered_copper_from_honeycomb","waxed_weathered_copper_golem_statue_from_honeycomb","waxed_weathered_copper_grate","waxed_weathered_copper_grate_from_honeycomb","waxed_weathered_copper_grate_from_waxed_weathered_copper_stonecutting","waxed_weathered_copper_lantern_from_honeycomb","waxed_weathered_copper_trapdoor_from_honeycomb","waxed_weathered_cut_copper",
  "waxed_weathered_cut_copper_from_honeycomb","waxed_weathered_cut_copper_from_waxed_weathered_copper_stonecutting","waxed_weathered_cut_copper_slab","waxed_weathered_cut_copper_slab_from_honeycomb","waxed_weathered_cut_copper_slab_from_waxed_weathered_copper_stonecutting","waxed_weathered_cut_copper_slab_from_waxed_weathered_cut_copper_stonecutting","waxed_weathered_cut_copper_stairs","waxed_weathered_cut_copper_stairs_from_honeycomb","waxed_weathered_cut_copper_stairs_from_waxed_weathered_copper_stonecutting","waxed_weathered_cut_copper_stairs_from_waxed_weathered_cut_copper_stonecutting","waxed_weathered_lightning_rod_from_honeycomb","wayfinder_armor_trim_smithing_template",
  "wayfinder_armor_trim_smithing_template_smithing_trim","weathered_chiseled_copper","weathered_chiseled_copper_from_weathered_copper_stonecutting","weathered_chiseled_copper_from_weathered_cut_copper_stonecutting","weathered_copper_bulb","weathered_copper_grate","weathered_copper_grate_from_weathered_copper_stonecutting","weathered_cut_copper","weathered_cut_copper_from_weathered_copper_stonecutting","weathered_cut_copper_slab","weathered_cut_copper_slab_from_weathered_copper_stonecutting","weathered_cut_copper_slab_from_weathered_cut_copper_stonecutting",
  "weathered_cut_copper_stairs","weathered_cut_copper_stairs_from_weathered_copper_stonecutting","weathered_cut_copper_stairs_from_weathered_cut_copper_stonecutting","wheat","white_banner","white_bed","white_bundle","white_candle","white_carpet","white_concrete_powder","white_concrete_slab","white_concrete_slab_from_white_concrete_stonecutting",
  "white_concrete_stairs","white_concrete_stairs_from_white_concrete_stonecutting","white_cushion","white_dye","white_dye_from_lily_of_the_valley","white_glazed_terracotta","white_harness","white_shulker_box","white_stained_glass","white_stained_glass_pane","white_stained_glass_pane_from_glass_pane","white_terracotta",
  "white_wool_from_string","white_wool_slab","white_wool_stairs","wild_armor_trim_smithing_template","wild_armor_trim_smithing_template_smithing_trim","wind_charge","wolf_armor","wolf_armor_dyed","wooden_axe","wooden_hoe","wooden_pickaxe","wooden_shovel",
  "wooden_spear","wooden_sword","writable_book","yellow_banner","yellow_bed","yellow_bundle","yellow_candle","yellow_carpet","yellow_concrete_powder","yellow_concrete_slab","yellow_concrete_slab_from_yellow_concrete_stonecutting","yellow_concrete_stairs",
  "yellow_concrete_stairs_from_yellow_concrete_stonecutting","yellow_cushion","yellow_dye_from_dandelion","yellow_dye_from_golden_dandelion","yellow_dye_from_sunflower","yellow_dye_from_wildflowers","yellow_glazed_terracotta","yellow_harness","yellow_shulker_box","yellow_stained_glass","yellow_stained_glass_pane","yellow_stained_glass_pane_from_glass_pane",
  "yellow_terracotta","yellow_wool_slab","yellow_wool_stairs"
];
const CMD_LOOT_TABLE_IDS = [
  "archaeology/desert_pyramid","archaeology/desert_well","archaeology/ocean_ruin_cold","archaeology/ocean_ruin_warm","archaeology/trail_ruins_common","archaeology/trail_ruins_rare","barrels/abandoned_camp_barrel","blocks/acacia_button","blocks/acacia_door","blocks/acacia_fence","blocks/acacia_fence_gate","blocks/acacia_hanging_sign",
  "blocks/acacia_leaves","blocks/acacia_log","blocks/acacia_planks","blocks/acacia_pressure_plate","blocks/acacia_sapling","blocks/acacia_shelf","blocks/acacia_sign","blocks/acacia_slab","blocks/acacia_stairs","blocks/acacia_trapdoor","blocks/acacia_wood","blocks/activator_rail",
  "blocks/allium","blocks/amethyst_block","blocks/amethyst_cluster","blocks/ancient_debris","blocks/andesite","blocks/andesite_slab","blocks/andesite_stairs","blocks/andesite_wall","blocks/anvil","blocks/attached_melon_stem","blocks/attached_pumpkin_stem","blocks/azalea",
  "blocks/azalea_leaves","blocks/azure_bluet","blocks/bamboo","blocks/bamboo_block","blocks/bamboo_button","blocks/bamboo_door","blocks/bamboo_fence","blocks/bamboo_fence_gate","blocks/bamboo_hanging_sign","blocks/bamboo_mosaic","blocks/bamboo_mosaic_slab","blocks/bamboo_mosaic_stairs",
  "blocks/bamboo_planks","blocks/bamboo_pressure_plate","blocks/bamboo_sapling","blocks/bamboo_shelf","blocks/bamboo_sign","blocks/bamboo_slab","blocks/bamboo_stairs","blocks/bamboo_trapdoor","blocks/barrel","blocks/basalt","blocks/beacon","blocks/bee_nest",
  "blocks/beehive","blocks/beetroots","blocks/bell","blocks/big_dripleaf","blocks/big_dripleaf_stem","blocks/birch_button","blocks/birch_door","blocks/birch_fence","blocks/birch_fence_gate","blocks/birch_hanging_sign","blocks/birch_leaves","blocks/birch_log",
  "blocks/birch_planks","blocks/birch_pressure_plate","blocks/birch_sapling","blocks/birch_shelf","blocks/birch_sign","blocks/birch_slab","blocks/birch_stairs","blocks/birch_trapdoor","blocks/birch_wood","blocks/black_banner","blocks/black_bed","blocks/black_candle",
  "blocks/black_candle_cake","blocks/black_carpet","blocks/black_concrete","blocks/black_concrete_powder","blocks/black_concrete_slab","blocks/black_concrete_stairs","blocks/black_glazed_terracotta","blocks/black_shulker_box","blocks/black_stained_glass","blocks/black_stained_glass_pane","blocks/black_terracotta","blocks/black_wool",
  "blocks/black_wool_slab","blocks/black_wool_stairs","blocks/blackstone","blocks/blackstone_slab","blocks/blackstone_stairs","blocks/blackstone_wall","blocks/blast_furnace","blocks/blue_banner","blocks/blue_bed","blocks/blue_candle","blocks/blue_candle_cake","blocks/blue_carpet",
  "blocks/blue_concrete","blocks/blue_concrete_powder","blocks/blue_concrete_slab","blocks/blue_concrete_stairs","blocks/blue_glazed_terracotta","blocks/blue_ice","blocks/blue_orchid","blocks/blue_shulker_box","blocks/blue_stained_glass","blocks/blue_stained_glass_pane","blocks/blue_terracotta","blocks/blue_wool",
  "blocks/blue_wool_slab","blocks/blue_wool_stairs","blocks/bone_block","blocks/bookshelf","blocks/brain_coral","blocks/brain_coral_block","blocks/brain_coral_fan","blocks/brewing_stand","blocks/brick_slab","blocks/brick_stairs","blocks/brick_wall","blocks/bricks",
  "blocks/brown_banner","blocks/brown_bed","blocks/brown_candle","blocks/brown_candle_cake","blocks/brown_carpet","blocks/brown_concrete","blocks/brown_concrete_powder","blocks/brown_concrete_slab","blocks/brown_concrete_stairs","blocks/brown_glazed_terracotta","blocks/brown_mushroom","blocks/brown_mushroom_block",
  "blocks/brown_shulker_box","blocks/brown_stained_glass","blocks/brown_stained_glass_pane","blocks/brown_terracotta","blocks/brown_wool","blocks/brown_wool_slab","blocks/brown_wool_stairs","blocks/bubble_coral","blocks/bubble_coral_block","blocks/bubble_coral_fan","blocks/budding_amethyst","blocks/bush",
  "blocks/cactus","blocks/cactus_flower","blocks/cake","blocks/calcite","blocks/calibrated_sculk_sensor","blocks/campfire","blocks/candle","blocks/candle_cake","blocks/carrots","blocks/cartography_table","blocks/carved_pumpkin","blocks/cauldron",
  "blocks/cave_vines","blocks/cave_vines_plant","blocks/cherry_button","blocks/cherry_door","blocks/cherry_fence","blocks/cherry_fence_gate","blocks/cherry_hanging_sign","blocks/cherry_leaves","blocks/cherry_log","blocks/cherry_planks","blocks/cherry_pressure_plate","blocks/cherry_sapling",
  "blocks/cherry_shelf","blocks/cherry_sign","blocks/cherry_slab","blocks/cherry_stairs","blocks/cherry_trapdoor","blocks/cherry_wood","blocks/chest","blocks/chipped_anvil","blocks/chiseled_bookshelf","blocks/chiseled_cinnabar","blocks/chiseled_copper","blocks/chiseled_deepslate",
  "blocks/chiseled_nether_bricks","blocks/chiseled_polished_blackstone","blocks/chiseled_quartz_block","blocks/chiseled_red_sandstone","blocks/chiseled_resin_bricks","blocks/chiseled_sandstone","blocks/chiseled_stone_bricks","blocks/chiseled_sulfur","blocks/chiseled_tuff","blocks/chiseled_tuff_bricks","blocks/chorus_flower","blocks/chorus_plant",
  "blocks/cinnabar","blocks/cinnabar_brick_slab","blocks/cinnabar_brick_stairs","blocks/cinnabar_brick_wall","blocks/cinnabar_bricks","blocks/cinnabar_slab","blocks/cinnabar_stairs","blocks/cinnabar_wall","blocks/clay","blocks/closed_eyeblossom","blocks/coal_block","blocks/coal_ore",
  "blocks/coarse_dirt","blocks/cobbled_deepslate","blocks/cobbled_deepslate_slab","blocks/cobbled_deepslate_stairs","blocks/cobbled_deepslate_wall","blocks/cobblestone","blocks/cobblestone_slab","blocks/cobblestone_stairs","blocks/cobblestone_wall","blocks/cobweb","blocks/cocoa","blocks/comparator",
  "blocks/composter","blocks/conduit","blocks/copper_bars","blocks/copper_block","blocks/copper_bulb","blocks/copper_chain","blocks/copper_chest","blocks/copper_door","blocks/copper_golem_statue","blocks/copper_grate","blocks/copper_lantern","blocks/copper_ore",
  "blocks/copper_torch","blocks/copper_trapdoor","blocks/cornflower","blocks/cracked_deepslate_bricks","blocks/cracked_deepslate_tiles","blocks/cracked_nether_bricks","blocks/cracked_polished_blackstone_bricks","blocks/cracked_stone_bricks","blocks/crafter","blocks/crafting_table","blocks/creaking_heart","blocks/creeper_head",
  "blocks/crimson_button","blocks/crimson_door","blocks/crimson_fence","blocks/crimson_fence_gate","blocks/crimson_fungus","blocks/crimson_hanging_sign","blocks/crimson_hyphae","blocks/crimson_nylium","blocks/crimson_planks","blocks/crimson_pressure_plate","blocks/crimson_roots","blocks/crimson_shelf",
  "blocks/crimson_sign","blocks/crimson_slab","blocks/crimson_stairs","blocks/crimson_stem","blocks/crimson_trapdoor","blocks/crying_obsidian","blocks/cut_copper","blocks/cut_copper_slab","blocks/cut_copper_stairs","blocks/cut_red_sandstone","blocks/cut_red_sandstone_slab","blocks/cut_sandstone",
  "blocks/cut_sandstone_slab","blocks/cyan_banner","blocks/cyan_bed","blocks/cyan_candle","blocks/cyan_candle_cake","blocks/cyan_carpet","blocks/cyan_concrete","blocks/cyan_concrete_powder","blocks/cyan_concrete_slab","blocks/cyan_concrete_stairs","blocks/cyan_glazed_terracotta","blocks/cyan_shulker_box",
  "blocks/cyan_stained_glass","blocks/cyan_stained_glass_pane","blocks/cyan_terracotta","blocks/cyan_wool","blocks/cyan_wool_slab","blocks/cyan_wool_stairs","blocks/damaged_anvil","blocks/dandelion","blocks/dark_oak_button","blocks/dark_oak_door","blocks/dark_oak_fence","blocks/dark_oak_fence_gate",
  "blocks/dark_oak_hanging_sign","blocks/dark_oak_leaves","blocks/dark_oak_log","blocks/dark_oak_planks","blocks/dark_oak_pressure_plate","blocks/dark_oak_sapling","blocks/dark_oak_shelf","blocks/dark_oak_sign","blocks/dark_oak_slab","blocks/dark_oak_stairs","blocks/dark_oak_trapdoor","blocks/dark_oak_wood",
  "blocks/dark_prismarine","blocks/dark_prismarine_slab","blocks/dark_prismarine_stairs","blocks/daylight_detector","blocks/dead_brain_coral","blocks/dead_brain_coral_block","blocks/dead_brain_coral_fan","blocks/dead_bubble_coral","blocks/dead_bubble_coral_block","blocks/dead_bubble_coral_fan","blocks/dead_bush","blocks/dead_fire_coral",
  "blocks/dead_fire_coral_block","blocks/dead_fire_coral_fan","blocks/dead_horn_coral","blocks/dead_horn_coral_block","blocks/dead_horn_coral_fan","blocks/dead_tube_coral","blocks/dead_tube_coral_block","blocks/dead_tube_coral_fan","blocks/decorated_pot","blocks/deepslate","blocks/deepslate_brick_slab","blocks/deepslate_brick_stairs",
  "blocks/deepslate_brick_wall","blocks/deepslate_bricks","blocks/deepslate_coal_ore","blocks/deepslate_copper_ore","blocks/deepslate_diamond_ore","blocks/deepslate_emerald_ore","blocks/deepslate_gold_ore","blocks/deepslate_iron_ore","blocks/deepslate_lapis_ore","blocks/deepslate_redstone_ore","blocks/deepslate_tile_slab","blocks/deepslate_tile_stairs",
  "blocks/deepslate_tile_wall","blocks/deepslate_tiles","blocks/detector_rail","blocks/diamond_block","blocks/diamond_ore","blocks/diorite","blocks/diorite_slab","blocks/diorite_stairs","blocks/diorite_wall","blocks/dirt","blocks/dirt_path","blocks/dispenser",
  "blocks/dragon_egg","blocks/dragon_head","blocks/dried_ghast","blocks/dried_kelp_block","blocks/dripstone_block","blocks/dropper","blocks/emerald_block","blocks/emerald_ore","blocks/enchanting_table","blocks/end_rod","blocks/end_stone","blocks/end_stone_brick_slab",
  "blocks/end_stone_brick_stairs","blocks/end_stone_brick_wall","blocks/end_stone_bricks","blocks/ender_chest","blocks/exposed_chiseled_copper","blocks/exposed_copper","blocks/exposed_copper_bars","blocks/exposed_copper_bulb","blocks/exposed_copper_chain","blocks/exposed_copper_chest","blocks/exposed_copper_door","blocks/exposed_copper_golem_statue",
  "blocks/exposed_copper_grate","blocks/exposed_copper_lantern","blocks/exposed_copper_trapdoor","blocks/exposed_cut_copper","blocks/exposed_cut_copper_slab","blocks/exposed_cut_copper_stairs","blocks/exposed_lightning_rod","blocks/farmland","blocks/fern","blocks/fire","blocks/fire_coral","blocks/fire_coral_block",
  "blocks/fire_coral_fan","blocks/firefly_bush","blocks/fletching_table","blocks/flower_pot","blocks/flowering_azalea","blocks/flowering_azalea_leaves","blocks/frogspawn","blocks/frosted_ice","blocks/furnace","blocks/gilded_blackstone","blocks/glass","blocks/glass_pane",
  "blocks/glow_lichen","blocks/glowstone","blocks/gold_block","blocks/gold_ore","blocks/golden_dandelion","blocks/granite","blocks/granite_slab","blocks/granite_stairs","blocks/granite_wall","blocks/grass_block","blocks/gravel","blocks/gray_banner",
  "blocks/gray_bed","blocks/gray_candle","blocks/gray_candle_cake","blocks/gray_carpet","blocks/gray_concrete","blocks/gray_concrete_powder","blocks/gray_concrete_slab","blocks/gray_concrete_stairs","blocks/gray_glazed_terracotta","blocks/gray_shulker_box","blocks/gray_stained_glass","blocks/gray_stained_glass_pane",
  "blocks/gray_terracotta","blocks/gray_wool","blocks/gray_wool_slab","blocks/gray_wool_stairs","blocks/green_banner","blocks/green_bed","blocks/green_candle","blocks/green_candle_cake","blocks/green_carpet","blocks/green_concrete","blocks/green_concrete_powder","blocks/green_concrete_slab",
  "blocks/green_concrete_stairs","blocks/green_glazed_terracotta","blocks/green_shulker_box","blocks/green_stained_glass","blocks/green_stained_glass_pane","blocks/green_terracotta","blocks/green_wool","blocks/green_wool_slab","blocks/green_wool_stairs","blocks/grindstone","blocks/hanging_roots","blocks/hay_block",
  "blocks/heavy_core","blocks/heavy_weighted_pressure_plate","blocks/honey_block","blocks/honeycomb_block","blocks/hopper","blocks/horn_coral","blocks/horn_coral_block","blocks/horn_coral_fan","blocks/ice","blocks/infested_chiseled_stone_bricks","blocks/infested_cobblestone","blocks/infested_cracked_stone_bricks",
  "blocks/infested_deepslate","blocks/infested_mossy_stone_bricks","blocks/infested_stone","blocks/infested_stone_bricks","blocks/iron_bars","blocks/iron_block","blocks/iron_chain","blocks/iron_door","blocks/iron_ore","blocks/iron_trapdoor","blocks/jack_o_lantern","blocks/jukebox",
  "blocks/jungle_button","blocks/jungle_door","blocks/jungle_fence","blocks/jungle_fence_gate","blocks/jungle_hanging_sign","blocks/jungle_leaves","blocks/jungle_log","blocks/jungle_planks","blocks/jungle_pressure_plate","blocks/jungle_sapling","blocks/jungle_shelf","blocks/jungle_sign",
  "blocks/jungle_slab","blocks/jungle_stairs","blocks/jungle_trapdoor","blocks/jungle_wood","blocks/kelp","blocks/kelp_plant","blocks/ladder","blocks/lantern","blocks/lapis_block","blocks/lapis_ore","blocks/large_amethyst_bud","blocks/large_fern",
  "blocks/lava_cauldron","blocks/leaf_litter","blocks/lectern","blocks/lever","blocks/light_blue_banner","blocks/light_blue_bed","blocks/light_blue_candle","blocks/light_blue_candle_cake","blocks/light_blue_carpet","blocks/light_blue_concrete","blocks/light_blue_concrete_powder","blocks/light_blue_concrete_slab",
  "blocks/light_blue_concrete_stairs","blocks/light_blue_glazed_terracotta","blocks/light_blue_shulker_box","blocks/light_blue_stained_glass","blocks/light_blue_stained_glass_pane","blocks/light_blue_terracotta","blocks/light_blue_wool","blocks/light_blue_wool_slab","blocks/light_blue_wool_stairs","blocks/light_gray_banner","blocks/light_gray_bed","blocks/light_gray_candle",
  "blocks/light_gray_candle_cake","blocks/light_gray_carpet","blocks/light_gray_concrete","blocks/light_gray_concrete_powder","blocks/light_gray_concrete_slab","blocks/light_gray_concrete_stairs","blocks/light_gray_glazed_terracotta","blocks/light_gray_shulker_box","blocks/light_gray_stained_glass","blocks/light_gray_stained_glass_pane","blocks/light_gray_terracotta","blocks/light_gray_wool",
  "blocks/light_gray_wool_slab","blocks/light_gray_wool_stairs","blocks/light_weighted_pressure_plate","blocks/lightning_rod","blocks/lilac","blocks/lily_of_the_valley","blocks/lily_pad","blocks/lime_banner","blocks/lime_bed","blocks/lime_candle","blocks/lime_candle_cake","blocks/lime_carpet",
  "blocks/lime_concrete","blocks/lime_concrete_powder","blocks/lime_concrete_slab","blocks/lime_concrete_stairs","blocks/lime_glazed_terracotta","blocks/lime_shulker_box","blocks/lime_stained_glass","blocks/lime_stained_glass_pane","blocks/lime_terracotta","blocks/lime_wool","blocks/lime_wool_slab","blocks/lime_wool_stairs",
  "blocks/lodestone","blocks/loom","blocks/magenta_banner","blocks/magenta_bed","blocks/magenta_candle","blocks/magenta_candle_cake","blocks/magenta_carpet","blocks/magenta_concrete","blocks/magenta_concrete_powder","blocks/magenta_concrete_slab","blocks/magenta_concrete_stairs","blocks/magenta_glazed_terracotta",
  "blocks/magenta_shulker_box","blocks/magenta_stained_glass","blocks/magenta_stained_glass_pane","blocks/magenta_terracotta","blocks/magenta_wool","blocks/magenta_wool_slab","blocks/magenta_wool_stairs","blocks/magma_block","blocks/mangrove_button","blocks/mangrove_door","blocks/mangrove_fence","blocks/mangrove_fence_gate",
  "blocks/mangrove_hanging_sign","blocks/mangrove_leaves","blocks/mangrove_log","blocks/mangrove_planks","blocks/mangrove_pressure_plate","blocks/mangrove_propagule","blocks/mangrove_roots","blocks/mangrove_shelf","blocks/mangrove_sign","blocks/mangrove_slab","blocks/mangrove_stairs","blocks/mangrove_trapdoor",
  "blocks/mangrove_wood","blocks/medium_amethyst_bud","blocks/melon","blocks/melon_stem","blocks/moss_block","blocks/moss_carpet","blocks/mossy_cobblestone","blocks/mossy_cobblestone_slab","blocks/mossy_cobblestone_stairs","blocks/mossy_cobblestone_wall","blocks/mossy_stone_brick_slab","blocks/mossy_stone_brick_stairs",
  "blocks/mossy_stone_brick_wall","blocks/mossy_stone_bricks","blocks/mud","blocks/mud_brick_slab","blocks/mud_brick_stairs","blocks/mud_brick_wall","blocks/mud_bricks","blocks/muddy_mangrove_roots","blocks/mushroom_stem","blocks/mycelium","blocks/nether_brick_fence","blocks/nether_brick_slab",
  "blocks/nether_brick_stairs","blocks/nether_brick_wall","blocks/nether_bricks","blocks/nether_gold_ore","blocks/nether_portal","blocks/nether_quartz_ore","blocks/nether_sprouts","blocks/nether_wart","blocks/nether_wart_block","blocks/netherite_block","blocks/netherrack","blocks/note_block",
  "blocks/oak_button","blocks/oak_door","blocks/oak_fence","blocks/oak_fence_gate","blocks/oak_hanging_sign","blocks/oak_leaves","blocks/oak_log","blocks/oak_planks","blocks/oak_pressure_plate","blocks/oak_sapling","blocks/oak_shelf","blocks/oak_sign",
  "blocks/oak_slab","blocks/oak_stairs","blocks/oak_trapdoor","blocks/oak_wood","blocks/observer","blocks/obsidian","blocks/ochre_froglight","blocks/open_eyeblossom","blocks/orange_banner","blocks/orange_bed","blocks/orange_candle","blocks/orange_candle_cake",
  "blocks/orange_carpet","blocks/orange_concrete","blocks/orange_concrete_powder","blocks/orange_concrete_slab","blocks/orange_concrete_stairs","blocks/orange_glazed_terracotta","blocks/orange_poplar_leaves","blocks/orange_shulker_box","blocks/orange_stained_glass","blocks/orange_stained_glass_pane","blocks/orange_terracotta","blocks/orange_tulip",
  "blocks/orange_wool","blocks/orange_wool_slab","blocks/orange_wool_stairs","blocks/oxeye_daisy","blocks/oxidized_chiseled_copper","blocks/oxidized_copper","blocks/oxidized_copper_bars","blocks/oxidized_copper_bulb","blocks/oxidized_copper_chain","blocks/oxidized_copper_chest","blocks/oxidized_copper_door","blocks/oxidized_copper_golem_statue",
  "blocks/oxidized_copper_grate","blocks/oxidized_copper_lantern","blocks/oxidized_copper_trapdoor","blocks/oxidized_cut_copper","blocks/oxidized_cut_copper_slab","blocks/oxidized_cut_copper_stairs","blocks/oxidized_lightning_rod","blocks/packed_ice","blocks/packed_mud","blocks/pale_hanging_moss","blocks/pale_moss_block","blocks/pale_moss_carpet",
  "blocks/pale_oak_button","blocks/pale_oak_door","blocks/pale_oak_fence","blocks/pale_oak_fence_gate","blocks/pale_oak_hanging_sign","blocks/pale_oak_leaves","blocks/pale_oak_log","blocks/pale_oak_planks","blocks/pale_oak_pressure_plate","blocks/pale_oak_sapling","blocks/pale_oak_shelf","blocks/pale_oak_sign",
  "blocks/pale_oak_slab","blocks/pale_oak_stairs","blocks/pale_oak_trapdoor","blocks/pale_oak_wood","blocks/pearlescent_froglight","blocks/peony","blocks/petrified_oak_slab","blocks/piglin_head","blocks/pink_banner","blocks/pink_bed","blocks/pink_candle","blocks/pink_candle_cake",
  "blocks/pink_carpet","blocks/pink_concrete","blocks/pink_concrete_powder","blocks/pink_concrete_slab","blocks/pink_concrete_stairs","blocks/pink_glazed_terracotta","blocks/pink_petals","blocks/pink_shulker_box","blocks/pink_stained_glass","blocks/pink_stained_glass_pane","blocks/pink_terracotta","blocks/pink_tulip",
  "blocks/pink_wool","blocks/pink_wool_slab","blocks/pink_wool_stairs","blocks/piston","blocks/pitcher_crop","blocks/pitcher_plant","blocks/player_head","blocks/podzol","blocks/pointed_dripstone","blocks/polished_andesite","blocks/polished_andesite_slab","blocks/polished_andesite_stairs",
  "blocks/polished_basalt","blocks/polished_blackstone","blocks/polished_blackstone_brick_slab","blocks/polished_blackstone_brick_stairs","blocks/polished_blackstone_brick_wall","blocks/polished_blackstone_bricks","blocks/polished_blackstone_button","blocks/polished_blackstone_pressure_plate","blocks/polished_blackstone_slab","blocks/polished_blackstone_stairs","blocks/polished_blackstone_wall","blocks/polished_cinnabar",
  "blocks/polished_cinnabar_slab","blocks/polished_cinnabar_stairs","blocks/polished_cinnabar_wall","blocks/polished_deepslate","blocks/polished_deepslate_slab","blocks/polished_deepslate_stairs","blocks/polished_deepslate_wall","blocks/polished_diorite","blocks/polished_diorite_slab","blocks/polished_diorite_stairs","blocks/polished_granite","blocks/polished_granite_slab",
  "blocks/polished_granite_stairs","blocks/polished_sulfur","blocks/polished_sulfur_slab","blocks/polished_sulfur_stairs","blocks/polished_sulfur_wall","blocks/polished_tuff","blocks/polished_tuff_slab","blocks/polished_tuff_stairs","blocks/polished_tuff_wall","blocks/poplar_button","blocks/poplar_door","blocks/poplar_fence",
  "blocks/poplar_fence_gate","blocks/poplar_hanging_sign","blocks/poplar_log","blocks/poplar_planks","blocks/poplar_pressure_plate","blocks/poplar_sapling","blocks/poplar_shelf","blocks/poplar_sign","blocks/poplar_slab","blocks/poplar_stairs","blocks/poplar_trapdoor","blocks/poplar_wood",
  "blocks/poppy","blocks/potatoes","blocks/potent_sulfur","blocks/potted_acacia_sapling","blocks/potted_allium","blocks/potted_azalea_bush","blocks/potted_azure_bluet","blocks/potted_bamboo","blocks/potted_birch_sapling","blocks/potted_blue_orchid","blocks/potted_brown_mushroom","blocks/potted_cactus",
  "blocks/potted_cherry_sapling","blocks/potted_closed_eyeblossom","blocks/potted_cornflower","blocks/potted_crimson_fungus","blocks/potted_crimson_roots","blocks/potted_dandelion","blocks/potted_dark_oak_sapling","blocks/potted_dead_bush","blocks/potted_fern","blocks/potted_flowering_azalea_bush","blocks/potted_golden_dandelion","blocks/potted_jungle_sapling",
  "blocks/potted_lily_of_the_valley","blocks/potted_mangrove_propagule","blocks/potted_oak_sapling","blocks/potted_open_eyeblossom","blocks/potted_orange_tulip","blocks/potted_oxeye_daisy","blocks/potted_pale_oak_sapling","blocks/potted_pink_tulip","blocks/potted_poplar_sapling","blocks/potted_poppy","blocks/potted_red_mushroom","blocks/potted_red_tulip",
  "blocks/potted_spruce_sapling","blocks/potted_torchflower","blocks/potted_warped_fungus","blocks/potted_warped_roots","blocks/potted_white_tulip","blocks/potted_wither_rose","blocks/powder_snow","blocks/powder_snow_cauldron","blocks/powered_rail","blocks/prismarine","blocks/prismarine_brick_slab","blocks/prismarine_brick_stairs",
  "blocks/prismarine_bricks","blocks/prismarine_slab","blocks/prismarine_stairs","blocks/prismarine_wall","blocks/pumpkin","blocks/pumpkin_stem","blocks/purple_banner","blocks/purple_bed","blocks/purple_candle","blocks/purple_candle_cake","blocks/purple_carpet","blocks/purple_concrete",
  "blocks/purple_concrete_powder","blocks/purple_concrete_slab","blocks/purple_concrete_stairs","blocks/purple_glazed_terracotta","blocks/purple_shulker_box","blocks/purple_stained_glass","blocks/purple_stained_glass_pane","blocks/purple_terracotta","blocks/purple_wool","blocks/purple_wool_slab","blocks/purple_wool_stairs","blocks/purpur_block",
  "blocks/purpur_pillar","blocks/purpur_slab","blocks/purpur_stairs","blocks/quartz_block","blocks/quartz_bricks","blocks/quartz_pillar","blocks/quartz_slab","blocks/quartz_stairs","blocks/rail","blocks/raw_copper_block","blocks/raw_gold_block","blocks/raw_iron_block",
  "blocks/red_banner","blocks/red_bed","blocks/red_candle","blocks/red_candle_cake","blocks/red_carpet","blocks/red_concrete","blocks/red_concrete_powder","blocks/red_concrete_slab","blocks/red_concrete_stairs","blocks/red_glazed_terracotta","blocks/red_mushroom","blocks/red_mushroom_block",
  "blocks/red_nether_brick_slab","blocks/red_nether_brick_stairs","blocks/red_nether_brick_wall","blocks/red_nether_bricks","blocks/red_poplar_leaves","blocks/red_sand","blocks/red_sandstone","blocks/red_sandstone_slab","blocks/red_sandstone_stairs","blocks/red_sandstone_wall","blocks/red_shrub","blocks/red_shulker_box",
  "blocks/red_stained_glass","blocks/red_stained_glass_pane","blocks/red_terracotta","blocks/red_tulip","blocks/red_wool","blocks/red_wool_slab","blocks/red_wool_stairs","blocks/redstone_block","blocks/redstone_lamp","blocks/redstone_ore","blocks/redstone_torch","blocks/redstone_wire",
  "blocks/reinforced_deepslate","blocks/repeater","blocks/resin_block","blocks/resin_brick_slab","blocks/resin_brick_stairs","blocks/resin_brick_wall","blocks/resin_bricks","blocks/resin_clump","blocks/respawn_anchor","blocks/rooted_dirt","blocks/rose_bush","blocks/sand",
  "blocks/sandstone","blocks/sandstone_slab","blocks/sandstone_stairs","blocks/sandstone_wall","blocks/scaffolding","blocks/sculk","blocks/sculk_catalyst","blocks/sculk_sensor","blocks/sculk_shrieker","blocks/sculk_vein","blocks/sea_lantern","blocks/sea_pickle",
  "blocks/seagrass","blocks/shelf_mushroom","blocks/short_dry_grass","blocks/short_grass","blocks/shroomlight","blocks/shulker_box","blocks/skeleton_skull","blocks/slime_block","blocks/small_amethyst_bud","blocks/small_dripleaf","blocks/smithing_table","blocks/smoker",
  "blocks/smooth_basalt","blocks/smooth_quartz","blocks/smooth_quartz_slab","blocks/smooth_quartz_stairs","blocks/smooth_red_sandstone","blocks/smooth_red_sandstone_slab","blocks/smooth_red_sandstone_stairs","blocks/smooth_sandstone","blocks/smooth_sandstone_slab","blocks/smooth_sandstone_stairs","blocks/smooth_stone","blocks/smooth_stone_slab",
  "blocks/sniffer_egg","blocks/snow","blocks/snow_block","blocks/soul_campfire","blocks/soul_fire","blocks/soul_lantern","blocks/soul_sand","blocks/soul_soil","blocks/soul_torch","blocks/spawner","blocks/sponge","blocks/spore_blossom",
  "blocks/spruce_button","blocks/spruce_door","blocks/spruce_fence","blocks/spruce_fence_gate","blocks/spruce_hanging_sign","blocks/spruce_leaves","blocks/spruce_log","blocks/spruce_planks","blocks/spruce_pressure_plate","blocks/spruce_sapling","blocks/spruce_shelf","blocks/spruce_sign",
  "blocks/spruce_slab","blocks/spruce_stairs","blocks/spruce_trapdoor","blocks/spruce_wood","blocks/sticky_piston","blocks/stone","blocks/stone_brick_slab","blocks/stone_brick_stairs","blocks/stone_brick_wall","blocks/stone_bricks","blocks/stone_button","blocks/stone_pressure_plate",
  "blocks/stone_slab","blocks/stone_stairs","blocks/stonecutter","blocks/straw_bed","blocks/stripped_acacia_log","blocks/stripped_acacia_wood","blocks/stripped_bamboo_block","blocks/stripped_birch_log","blocks/stripped_birch_wood","blocks/stripped_cherry_log","blocks/stripped_cherry_wood","blocks/stripped_crimson_hyphae",
  "blocks/stripped_crimson_stem","blocks/stripped_dark_oak_log","blocks/stripped_dark_oak_wood","blocks/stripped_jungle_log","blocks/stripped_jungle_wood","blocks/stripped_mangrove_log","blocks/stripped_mangrove_wood","blocks/stripped_oak_log","blocks/stripped_oak_wood","blocks/stripped_pale_oak_log","blocks/stripped_pale_oak_wood","blocks/stripped_poplar_log",
  "blocks/stripped_poplar_wood","blocks/stripped_spruce_log","blocks/stripped_spruce_wood","blocks/stripped_warped_hyphae","blocks/stripped_warped_stem","blocks/sugar_cane","blocks/sulfur","blocks/sulfur_brick_slab","blocks/sulfur_brick_stairs","blocks/sulfur_brick_wall","blocks/sulfur_bricks","blocks/sulfur_slab",
  "blocks/sulfur_spike","blocks/sulfur_stairs","blocks/sulfur_wall","blocks/sunflower","blocks/suspicious_gravel","blocks/suspicious_sand","blocks/sweet_berry_bush","blocks/tall_dry_grass","blocks/tall_grass","blocks/tall_seagrass","blocks/target","blocks/terracotta",
  "blocks/tinted_glass","blocks/tnt","blocks/torch","blocks/torchflower","blocks/torchflower_crop","blocks/trapped_chest","blocks/trial_spawner","blocks/tripwire","blocks/tripwire_hook","blocks/tube_coral","blocks/tube_coral_block","blocks/tube_coral_fan",
  "blocks/tuff","blocks/tuff_brick_slab","blocks/tuff_brick_stairs","blocks/tuff_brick_wall","blocks/tuff_bricks","blocks/tuff_slab","blocks/tuff_stairs","blocks/tuff_wall","blocks/turtle_egg","blocks/twisting_vines","blocks/twisting_vines_plant","blocks/vault",
  "blocks/verdant_froglight","blocks/vine","blocks/warped_button","blocks/warped_door","blocks/warped_fence","blocks/warped_fence_gate","blocks/warped_fungus","blocks/warped_hanging_sign","blocks/warped_hyphae","blocks/warped_nylium","blocks/warped_planks","blocks/warped_pressure_plate",
  "blocks/warped_roots","blocks/warped_shelf","blocks/warped_sign","blocks/warped_slab","blocks/warped_stairs","blocks/warped_stem","blocks/warped_trapdoor","blocks/warped_wart_block","blocks/water_cauldron","blocks/waxed_chiseled_copper","blocks/waxed_copper_bars","blocks/waxed_copper_block",
  "blocks/waxed_copper_bulb","blocks/waxed_copper_chain","blocks/waxed_copper_chest","blocks/waxed_copper_door","blocks/waxed_copper_golem_statue","blocks/waxed_copper_grate","blocks/waxed_copper_lantern","blocks/waxed_copper_trapdoor","blocks/waxed_cut_copper","blocks/waxed_cut_copper_slab","blocks/waxed_cut_copper_stairs","blocks/waxed_exposed_chiseled_copper",
  "blocks/waxed_exposed_copper","blocks/waxed_exposed_copper_bars","blocks/waxed_exposed_copper_bulb","blocks/waxed_exposed_copper_chain","blocks/waxed_exposed_copper_chest","blocks/waxed_exposed_copper_door","blocks/waxed_exposed_copper_golem_statue","blocks/waxed_exposed_copper_grate","blocks/waxed_exposed_copper_lantern","blocks/waxed_exposed_copper_trapdoor","blocks/waxed_exposed_cut_copper","blocks/waxed_exposed_cut_copper_slab",
  "blocks/waxed_exposed_cut_copper_stairs","blocks/waxed_exposed_lightning_rod","blocks/waxed_lightning_rod","blocks/waxed_oxidized_chiseled_copper","blocks/waxed_oxidized_copper","blocks/waxed_oxidized_copper_bars","blocks/waxed_oxidized_copper_bulb","blocks/waxed_oxidized_copper_chain","blocks/waxed_oxidized_copper_chest","blocks/waxed_oxidized_copper_door","blocks/waxed_oxidized_copper_golem_statue","blocks/waxed_oxidized_copper_grate",
  "blocks/waxed_oxidized_copper_lantern","blocks/waxed_oxidized_copper_trapdoor","blocks/waxed_oxidized_cut_copper","blocks/waxed_oxidized_cut_copper_slab","blocks/waxed_oxidized_cut_copper_stairs","blocks/waxed_oxidized_lightning_rod","blocks/waxed_weathered_chiseled_copper","blocks/waxed_weathered_copper","blocks/waxed_weathered_copper_bars","blocks/waxed_weathered_copper_bulb","blocks/waxed_weathered_copper_chain","blocks/waxed_weathered_copper_chest",
  "blocks/waxed_weathered_copper_door","blocks/waxed_weathered_copper_golem_statue","blocks/waxed_weathered_copper_grate","blocks/waxed_weathered_copper_lantern","blocks/waxed_weathered_copper_trapdoor","blocks/waxed_weathered_cut_copper","blocks/waxed_weathered_cut_copper_slab","blocks/waxed_weathered_cut_copper_stairs","blocks/waxed_weathered_lightning_rod","blocks/weathered_chiseled_copper","blocks/weathered_copper","blocks/weathered_copper_bars",
  "blocks/weathered_copper_bulb","blocks/weathered_copper_chain","blocks/weathered_copper_chest","blocks/weathered_copper_door","blocks/weathered_copper_golem_statue","blocks/weathered_copper_grate","blocks/weathered_copper_lantern","blocks/weathered_copper_trapdoor","blocks/weathered_cut_copper","blocks/weathered_cut_copper_slab","blocks/weathered_cut_copper_stairs","blocks/weathered_lightning_rod",
  "blocks/weeping_vines","blocks/weeping_vines_plant","blocks/wet_sponge","blocks/wheat","blocks/white_banner","blocks/white_bed","blocks/white_candle","blocks/white_candle_cake","blocks/white_carpet","blocks/white_concrete","blocks/white_concrete_powder","blocks/white_concrete_slab",
  "blocks/white_concrete_stairs","blocks/white_glazed_terracotta","blocks/white_shulker_box","blocks/white_stained_glass","blocks/white_stained_glass_pane","blocks/white_terracotta","blocks/white_tulip","blocks/white_wool","blocks/white_wool_slab","blocks/white_wool_stairs","blocks/wildflowers","blocks/wither_rose",
  "blocks/wither_skeleton_skull","blocks/yellow_banner","blocks/yellow_bed","blocks/yellow_candle","blocks/yellow_candle_cake","blocks/yellow_carpet","blocks/yellow_concrete","blocks/yellow_concrete_powder","blocks/yellow_concrete_slab","blocks/yellow_concrete_stairs","blocks/yellow_glazed_terracotta","blocks/yellow_poplar_leaves",
  "blocks/yellow_shulker_box","blocks/yellow_stained_glass","blocks/yellow_stained_glass_pane","blocks/yellow_terracotta","blocks/yellow_wool","blocks/yellow_wool_slab","blocks/yellow_wool_stairs","blocks/zombie_head","brush/armadillo","carve/pumpkin","charged_creeper/creeper","charged_creeper/piglin",
  "charged_creeper/root","charged_creeper/skeleton","charged_creeper/wither_skeleton","charged_creeper/zombie","chests/abandoned_camp_common_chest","chests/abandoned_camp_secret_chest","chests/abandoned_mineshaft","chests/ancient_city","chests/ancient_city_ice_box","chests/bastion_bridge","chests/bastion_hoglin_stable","chests/bastion_other",
  "chests/bastion_treasure","chests/buried_treasure","chests/desert_pyramid","chests/end_city_treasure","chests/igloo_chest","chests/jungle_temple","chests/jungle_temple_dispenser","chests/nether_bridge","chests/pillager_outpost","chests/ruined_portal","chests/shipwreck_map","chests/shipwreck_supply",
  "chests/shipwreck_treasure","chests/simple_dungeon","chests/spawn_bonus_chest","chests/stronghold_corridor","chests/stronghold_crossing","chests/stronghold_library","chests/trial_chambers/corridor","chests/trial_chambers/entrance","chests/trial_chambers/intersection","chests/trial_chambers/intersection_barrel","chests/trial_chambers/reward","chests/trial_chambers/reward_common",
  "chests/trial_chambers/reward_ominous","chests/trial_chambers/reward_ominous_common","chests/trial_chambers/reward_ominous_rare","chests/trial_chambers/reward_ominous_unique","chests/trial_chambers/reward_rare","chests/trial_chambers/reward_unique","chests/trial_chambers/supply","chests/underwater_ruin_big","chests/underwater_ruin_small","chests/village/village_armorer","chests/village/village_butcher","chests/village/village_cartographer",
  "chests/village/village_desert_house","chests/village/village_fisher","chests/village/village_fletcher","chests/village/village_mason","chests/village/village_plains_house","chests/village/village_savanna_house","chests/village/village_shepherd","chests/village/village_snowy_house","chests/village/village_taiga_house","chests/village/village_tannery","chests/village/village_temple","chests/village/village_toolsmith",
  "chests/village/village_weaponsmith","chests/woodland_mansion","dispensers/trial_chambers/chamber","dispensers/trial_chambers/corridor","dispensers/trial_chambers/water","entities/allay","entities/armadillo","entities/armor_stand","entities/axolotl","entities/bat","entities/bee","entities/blaze",
  "entities/bogged","entities/breeze","entities/camel","entities/camel_husk","entities/cat","entities/cave_spider","entities/chicken","entities/cod","entities/copper_golem","entities/cow","entities/creaking","entities/creeper",
  "entities/dolphin","entities/donkey","entities/drowned","entities/elder_guardian","entities/ender_dragon","entities/enderman","entities/endermite","entities/evoker","entities/fox","entities/frog","entities/ghast","entities/giant",
  "entities/glow_squid","entities/goat","entities/guardian","entities/happy_ghast","entities/hoglin","entities/horse","entities/husk","entities/illusioner","entities/iron_golem","entities/llama","entities/magma_cube","entities/mannequin",
  "entities/mooshroom","entities/mule","entities/nautilus","entities/ocelot","entities/panda","entities/parched","entities/parrot","entities/phantom","entities/pig","entities/piglin","entities/piglin_brute","entities/pillager",
  "entities/player","entities/polar_bear","entities/pufferfish","entities/rabbit","entities/ravager","entities/salmon","entities/sheep","entities/sheep/black","entities/sheep/blue","entities/sheep/brown","entities/sheep/cyan","entities/sheep/gray",
  "entities/sheep/green","entities/sheep/light_blue","entities/sheep/light_gray","entities/sheep/lime","entities/sheep/magenta","entities/sheep/orange","entities/sheep/pink","entities/sheep/purple","entities/sheep/red","entities/sheep/white","entities/sheep/yellow","entities/shulker",
  "entities/silverfish","entities/skeleton","entities/skeleton_horse","entities/slime","entities/sniffer","entities/snow_golem","entities/spider","entities/squid","entities/stray","entities/strider","entities/sulfur_cube","entities/tadpole",
  "entities/trader_llama","entities/tropical_fish","entities/turtle","entities/vex","entities/villager","entities/vindicator","entities/wandering_trader","entities/warden","entities/witch","entities/wither","entities/wither_skeleton","entities/wolf",
  "entities/zoglin","entities/zombie","entities/zombie_horse","entities/zombie_nautilus","entities/zombie_villager","entities/zombified_piglin","equipment/trial_chamber","equipment/trial_chamber_melee","equipment/trial_chamber_ranged","gameplay/armadillo_shed","gameplay/cat_morning_gift","gameplay/chicken_lay",
  "gameplay/fishing","gameplay/fishing/fish","gameplay/fishing/junk","gameplay/fishing/treasure","gameplay/hero_of_the_village/armorer_gift","gameplay/hero_of_the_village/baby_gift","gameplay/hero_of_the_village/butcher_gift","gameplay/hero_of_the_village/cartographer_gift","gameplay/hero_of_the_village/cleric_gift","gameplay/hero_of_the_village/farmer_gift","gameplay/hero_of_the_village/fisherman_gift","gameplay/hero_of_the_village/fletcher_gift",
  "gameplay/hero_of_the_village/leatherworker_gift","gameplay/hero_of_the_village/librarian_gift","gameplay/hero_of_the_village/mason_gift","gameplay/hero_of_the_village/shepherd_gift","gameplay/hero_of_the_village/toolsmith_gift","gameplay/hero_of_the_village/unemployed_gift","gameplay/hero_of_the_village/weaponsmith_gift","gameplay/panda_sneeze","gameplay/piglin_bartering","gameplay/sniffer_digging","gameplay/turtle_grow","harvest/beehive",
  "harvest/cave_vine","harvest/sweet_berry_bush","pots/trial_chambers/corridor","shearing/bogged","shearing/mooshroom","shearing/mooshroom/brown","shearing/mooshroom/red","shearing/sheep","shearing/sheep/black","shearing/sheep/blue","shearing/sheep/brown","shearing/sheep/cyan",
  "shearing/sheep/gray","shearing/sheep/green","shearing/sheep/light_blue","shearing/sheep/light_gray","shearing/sheep/lime","shearing/sheep/magenta","shearing/sheep/orange","shearing/sheep/pink","shearing/sheep/purple","shearing/sheep/red","shearing/sheep/white","shearing/sheep/yellow",
  "shearing/snow_golem","spawners/ominous/trial_chamber/consumables","spawners/ominous/trial_chamber/key","spawners/trial_chamber/consumables","spawners/trial_chamber/items_to_drop_when_ominous","spawners/trial_chamber/key","till/rooted_dirt"
];
const CMD_ENCHANT_IDS = [
  "aqua_affinity","bane_of_arthropods","binding_curse","blast_protection","breach","channeling","density","depth_strider","efficiency","feather_falling","fire_aspect","fire_protection",
  "flame","fortune","frost_walker","impaling","infinity","knockback","looting","loyalty","luck_of_the_sea","lunge","lure","mending",
  "multishot","piercing","power","projectile_protection","protection","punch","quick_charge","respiration","riptide","sharpness","silk_touch","smite",
  "soul_speed","sweeping_edge","swift_sneak","thorns","unbreaking","vanishing_curse","wind_burst"
];
const CMD_DIALOG_IDS = [
  "custom_options","quick_actions","server_links"
];
const CMD_FEATURE_IDS = [
  "acacia","amethyst_geode","azalea_tree","bamboo_no_podzol","bamboo_some_podzol","bamboo_vegetation","basalt_blobs","basalt_pillar","berry_bush","birch","birch_bees_0002","birch_bees_0002_leaf_litter",
  "birch_bees_002","birch_bees_005","birch_leaf_litter","birch_tall","blackstone_blobs","blue_ice","bonus_chest","brown_mushroom","bush","cactus","cave_vine","cave_vine_in_moss",
  "cherry","cherry_bees_005","chorus_plant","clay_pool_with_dripleaves","clay_with_dripleaves","coral/block_decoration","coral/brain_block","coral/bubble_block","coral/fire_block","coral/horn_block","coral/tube_block","crimson_forest_vegetation",
  "crimson_fungus","crimson_fungus_planted","crimson_roots","dark_forest_vegetation","dark_oak","dark_oak_leaf_litter","dead_bush","delta","desert_well","disk_clay","disk_grass","disk_gravel",
  "disk_sand","dripleaf","dripstone_cluster","dry_grass","end_gateway_delayed","end_gateway_return","end_island","end_platform","end_podium_active","end_podium_inactive","end_spike","fallen_birch_tree",
  "fallen_jungle_tree","fallen_oak_tree","fallen_poplar_tree","fallen_spruce_tree","fallen_super_birch_tree","fancy_oak","fancy_oak_bees","fancy_oak_bees_0002_leaf_litter","fancy_oak_bees_002","fancy_oak_bees_005","fancy_oak_leaf_litter","firefly_bush",
  "flower_cherry","flower_default","flower_flower_forest","flower_meadow","flower_pale_garden","flower_plain","flower_swamp","forest_flowers","forest_rock","fossil_coal","fossil_diamonds","freeze_top_layer",
  "glow_lichen","glowstone_extra","grass","grass_jungle","huge_brown_mushroom","huge_red_mushroom","ice_patch","ice_spike","iceberg_blue","iceberg_packed","jungle_bush","jungle_tree",
  "jungle_tree_no_vine","kelp","lake_lava","large_basalt_columns","large_dripstone","large_fern","leaf_litter","lush_caves_clay","mangrove","mangrove_vegetation","meadow_trees","mega_jungle_tree",
  "mega_pine","mega_spruce","melon","monster_room","moss_patch","moss_patch_bonemeal","moss_patch_ceiling","moss_vegetation","mushroom_island_vegetation","nether_sprouts","nylium_bonemeal","oak",
  "oak_bees_0002_leaf_litter","oak_bees_002","oak_bees_005","oak_leaf_litter","orange_poplar","orange_poplar_leaf_litter","ore_ancient_debris_large","ore_ancient_debris_small","ore_andesite","ore_blackstone","ore_clay","ore_coal",
  "ore_coal_buried","ore_copper_large","ore_copper_small","ore_diamond_buried","ore_diamond_large","ore_diamond_medium","ore_diamond_small","ore_diorite","ore_dirt","ore_emerald","ore_gold","ore_gold_buried",
  "ore_granite","ore_gravel","ore_gravel_nether","ore_infested","ore_iron","ore_iron_small","ore_lapis","ore_lapis_buried","ore_magma","ore_nether_gold","ore_quartz","ore_redstone",
  "ore_soul_sand","ore_tuff","pale_forest_flower","pale_garden_vegetation","pale_moss_patch","pale_moss_patch_bonemeal","pale_moss_vegetation","pale_oak","pale_oak_bonemeal","pale_oak_creaking","patch_fire","patch_soul_fire",
  "pile_hay","pile_ice","pile_melon","pile_pumpkin","pile_snow","pine","pointed_dripstone","pumpkin","red_mushroom","red_poplar","red_poplar_leaf_litter","red_shrub",
  "rooted_azalea_tree","rooted_sulfur_spring","sculk_patch_ancient_city","sculk_patch_deep_dark","sculk_vein","sea_pickle","seagrass_mid","seagrass_short","seagrass_slightly_less_short","seagrass_tall","small_basalt_columns","spore_blossom",
  "spring_lava_frozen","spring_lava_nether","spring_lava_overworld","spring_nether_closed","spring_nether_open","spring_water","spruce","sugar_cane","sulfur_pool","sulfur_spike","sulfur_spike_cluster","sulfur_spring",
  "sunflower","super_birch_bees","super_birch_bees_0002","swamp_oak","taiga_grass","tall_grass","tall_mangrove","trees_badlands","trees_birch","trees_birch_and_oak_leaf_litter","trees_dappled_forest","trees_flower_forest",
  "trees_grove","trees_jungle","trees_old_growth_pine_taiga","trees_old_growth_spruce_taiga","trees_plains","trees_savanna","trees_snowy","trees_sparse_jungle","trees_taiga","trees_water","trees_windswept_hills","twisting_vines",
  "underwater_magma","vines","void_start_platform","warm_ocean_vegetation","warped_forest_vegetation","warped_fungus","warped_fungus_planted","waterlily","weeping_vines","wildflower","yellow_poplar","yellow_poplar_leaf_litter"
];
const CMD_TEMPLATE_POOL_IDS = [
  "abandoned_camp/camp/bamboo_jungle","abandoned_camp/camp/birch_forest","abandoned_camp/camp/cherry_grove","abandoned_camp/camp/dappled_forest","abandoned_camp/camp/flower_forest","abandoned_camp/camp/forest","abandoned_camp/camp/meadow","abandoned_camp/camp/old_growth_birch_forest","abandoned_camp/camp/old_growth_pine_taiga","abandoned_camp/camp/old_growth_spruce_taiga","abandoned_camp/camp/pale_garden","abandoned_camp/camp/savanna",
  "abandoned_camp/camp/snowy_taiga","abandoned_camp/camp/sparse_jungle","abandoned_camp/camp/swamp","abandoned_camp/camp/taiga","abandoned_camp/camp/windswept_forest","abandoned_camp/camp/wooded_badlands","abandoned_camp/tent/bamboo_jungle","abandoned_camp/tent/birch_forest","abandoned_camp/tent/cherry_grove","abandoned_camp/tent/dappled_forest","abandoned_camp/tent/flower_forest","abandoned_camp/tent/forest",
  "abandoned_camp/tent/meadow","abandoned_camp/tent/old_growth_birch_forest","abandoned_camp/tent/old_growth_pine_taiga","abandoned_camp/tent/old_growth_spruce_taiga","abandoned_camp/tent/pale_garden","abandoned_camp/tent/savanna","abandoned_camp/tent/snowy_taiga","abandoned_camp/tent/sparse_jungle","abandoned_camp/tent/swamp","abandoned_camp/tent/taiga","abandoned_camp/tent/windswept_forest","abandoned_camp/tent/wooded_badlands",
  "abandoned_camp/trees/acacia","abandoned_camp/trees/bamboo","abandoned_camp/trees/birch","abandoned_camp/trees/birch_bees","abandoned_camp/trees/cherry","abandoned_camp/trees/cherry_bees","abandoned_camp/trees/fancy_oak","abandoned_camp/trees/fancy_oak_bees","abandoned_camp/trees/jungle","abandoned_camp/trees/mega_jungle","abandoned_camp/trees/mega_pine","abandoned_camp/trees/oak",
  "abandoned_camp/trees/orange_poplar","abandoned_camp/trees/pale_oak","abandoned_camp/trees/pine","abandoned_camp/trees/red_poplar","abandoned_camp/trees/spruce","abandoned_camp/trees/spruce_on_snow","abandoned_camp/trees/super_birch_bees","abandoned_camp/trees/thick_spruce","abandoned_camp/trees/yellow_poplar","ancient_city/city/entrance","ancient_city/city_center","ancient_city/city_center/walls",
  "ancient_city/sculk","ancient_city/structures","ancient_city/walls","ancient_city/walls/no_corners","bastion/blocks/gold","bastion/bridge/bridge_pieces","bastion/bridge/connectors","bastion/bridge/legs","bastion/bridge/rampart_plates","bastion/bridge/ramparts","bastion/bridge/starting_pieces","bastion/bridge/walls",
  "bastion/hoglin_stable/connectors","bastion/hoglin_stable/large_stables/inner","bastion/hoglin_stable/large_stables/outer","bastion/hoglin_stable/mirrored_starting_pieces","bastion/hoglin_stable/posts","bastion/hoglin_stable/rampart_plates","bastion/hoglin_stable/ramparts","bastion/hoglin_stable/small_stables/inner","bastion/hoglin_stable/small_stables/outer","bastion/hoglin_stable/stairs","bastion/hoglin_stable/starting_pieces","bastion/hoglin_stable/wall_bases",
  "bastion/hoglin_stable/walls","bastion/mobs/hoglin","bastion/mobs/piglin","bastion/mobs/piglin_melee","bastion/starts","bastion/treasure/bases","bastion/treasure/bases/centers","bastion/treasure/brains","bastion/treasure/connectors","bastion/treasure/corners/bottom","bastion/treasure/corners/edges","bastion/treasure/corners/middle",
  "bastion/treasure/corners/top","bastion/treasure/entrances","bastion/treasure/extensions/houses","bastion/treasure/extensions/large_pool","bastion/treasure/extensions/small_pool","bastion/treasure/ramparts","bastion/treasure/roofs","bastion/treasure/stairs","bastion/treasure/walls","bastion/treasure/walls/bottom","bastion/treasure/walls/mid","bastion/treasure/walls/outer",
  "bastion/treasure/walls/top","bastion/units/center_pieces","bastion/units/edge_wall_units","bastion/units/edges","bastion/units/fillers/stage_0","bastion/units/large_ramparts","bastion/units/pathways","bastion/units/rampart_plates","bastion/units/ramparts","bastion/units/stages/rot/stage_1","bastion/units/stages/stage_0","bastion/units/stages/stage_1",
  "bastion/units/stages/stage_2","bastion/units/stages/stage_3","bastion/units/wall_units","bastion/units/walls/wall_bases","empty","pillager_outpost/base_plates","pillager_outpost/feature_plates","pillager_outpost/features","pillager_outpost/towers","trail_ruins/buildings","trail_ruins/buildings/grouped","trail_ruins/decor",
  "trail_ruins/roads","trail_ruins/tower","trail_ruins/tower/additions","trail_ruins/tower/tower_top","trial_chambers/atrium","trial_chambers/chamber/addon","trial_chambers/chamber/assembly","trial_chambers/chamber/end","trial_chambers/chamber/entrance_cap","trial_chambers/chamber/eruption","trial_chambers/chamber/pedestal","trial_chambers/chamber/slanted",
  "trial_chambers/chambers/end","trial_chambers/chests/contents/supply","trial_chambers/chests/supply","trial_chambers/corridor","trial_chambers/corridor/slices","trial_chambers/corridors/addon/lower","trial_chambers/corridors/addon/middle","trial_chambers/corridors/addon/middle_upper","trial_chambers/decor","trial_chambers/decor/bed","trial_chambers/decor/chamber","trial_chambers/decor/disposal",
  "trial_chambers/dispensers/chamber","trial_chambers/entrance","trial_chambers/hallway","trial_chambers/hallway/fallback","trial_chambers/reward/all","trial_chambers/reward/contents/default","trial_chambers/reward/ominous_vault","trial_chambers/spawner/all","trial_chambers/spawner/breeze","trial_chambers/spawner/contents/breeze","trial_chambers/spawner/melee","trial_chambers/spawner/melee/husk",
  "trial_chambers/spawner/melee/spider","trial_chambers/spawner/melee/zombie","trial_chambers/spawner/ranged","trial_chambers/spawner/ranged/poison_skeleton","trial_chambers/spawner/ranged/skeleton","trial_chambers/spawner/ranged/stray","trial_chambers/spawner/slow_ranged","trial_chambers/spawner/slow_ranged/poison_skeleton","trial_chambers/spawner/slow_ranged/skeleton","trial_chambers/spawner/slow_ranged/stray","trial_chambers/spawner/small_melee","trial_chambers/spawner/small_melee/baby_zombie",
  "trial_chambers/spawner/small_melee/cave_spider","trial_chambers/spawner/small_melee/silverfish","trial_chambers/spawner/small_melee/slime","village/common/animals","village/common/butcher_animals","village/common/cats","village/common/iron_golem","village/common/sheep","village/common/well_bottoms","village/desert/camel","village/desert/decor","village/desert/houses",
  "village/desert/streets","village/desert/terminators","village/desert/town_centers","village/desert/villagers","village/desert/zombie/decor","village/desert/zombie/houses","village/desert/zombie/streets","village/desert/zombie/terminators","village/desert/zombie/villagers","village/plains/decor","village/plains/houses","village/plains/streets",
  "village/plains/terminators","village/plains/town_centers","village/plains/trees","village/plains/villagers","village/plains/zombie/decor","village/plains/zombie/houses","village/plains/zombie/streets","village/plains/zombie/villagers","village/savanna/decor","village/savanna/houses","village/savanna/streets","village/savanna/terminators",
  "village/savanna/town_centers","village/savanna/trees","village/savanna/villagers","village/savanna/zombie/decor","village/savanna/zombie/houses","village/savanna/zombie/streets","village/savanna/zombie/terminators","village/savanna/zombie/villagers","village/snowy/decor","village/snowy/houses","village/snowy/streets","village/snowy/terminators",
  "village/snowy/town_centers","village/snowy/trees","village/snowy/villagers","village/snowy/zombie/decor","village/snowy/zombie/houses","village/snowy/zombie/streets","village/snowy/zombie/villagers","village/taiga/decor","village/taiga/houses","village/taiga/streets","village/taiga/terminators","village/taiga/town_centers",
  "village/taiga/villagers","village/taiga/zombie/decor","village/taiga/zombie/houses","village/taiga/zombie/streets","village/taiga/zombie/villagers"
];
const CMD_STRUCTURE_IDS = [
  "abandoned_camp_bamboo_jungle","abandoned_camp_birch_forest","abandoned_camp_cherry_grove","abandoned_camp_dappled_forest","abandoned_camp_flower_forest","abandoned_camp_forest","abandoned_camp_meadow","abandoned_camp_old_growth_birch_forest","abandoned_camp_old_growth_pine_taiga","abandoned_camp_old_growth_spruce_taiga","abandoned_camp_pale_garden","abandoned_camp_savanna",
  "abandoned_camp_snowy_taiga","abandoned_camp_sparse_jungle","abandoned_camp_swamp","abandoned_camp_taiga","abandoned_camp_windswept_forest","abandoned_camp_wooded_badlands","ancient_city","bastion_remnant","buried_treasure","desert_pyramid","end_city","fortress",
  "igloo","jungle_pyramid","mansion","mineshaft","mineshaft_mesa","monument","nether_fossil","ocean_ruin_cold","ocean_ruin_warm","pillager_outpost","ruined_portal","ruined_portal_desert",
  "ruined_portal_jungle","ruined_portal_mountain","ruined_portal_nether","ruined_portal_ocean","ruined_portal_swamp","shipwreck","shipwreck_beached","stronghold","swamp_hut","trail_ruins","trial_chambers","village_desert",
  "village_plains","village_savanna","village_snowy","village_taiga"
];
const CMD_BIOME_IDS = [
  "badlands","bamboo_jungle","basalt_deltas","beach","birch_forest","cherry_grove","cold_ocean","crimson_forest","dappled_forest","dark_forest","deep_cold_ocean","deep_dark",
  "deep_frozen_ocean","deep_lukewarm_ocean","deep_ocean","desert","dripstone_caves","end_barrens","end_highlands","end_midlands","eroded_badlands","flower_forest","forest","frozen_ocean",
  "frozen_peaks","frozen_river","grove","ice_spikes","jagged_peaks","jungle","lukewarm_ocean","lush_caves","mangrove_swamp","meadow","mushroom_fields","nether_wastes",
  "ocean","old_growth_birch_forest","old_growth_pine_taiga","old_growth_spruce_taiga","pale_garden","plains","river","savanna","savanna_plateau","small_end_islands","snowy_beach","snowy_plains",
  "snowy_slopes","snowy_taiga","soul_sand_valley","sparse_jungle","stony_peaks","stony_shore","sulfur_caves","sunflower_plains","swamp","taiga","the_end","the_void",
  "warm_ocean","warped_forest","windswept_forest","windswept_gravelly_hills","windswept_hills","windswept_savanna","wooded_badlands"
];
const CMD_FLOAT_PROVIDER_IDS = [
  "brewing/speed_default","cooking/fast_speed_multiplier","cooking/normal_speed_multiplier","cooking/speed_default"
];
const CMD_INT_PROVIDER_IDS = [
  "brewing/uses_default","compostable/always_add_one","compostable/low","compostable/low_medium","compostable/medium","compostable/medium_high","cooking/fast_burn_time_reduction_factor","cooking/normal_burn_time_reduction_factor","cooking/time_bamboo","cooking/time_blaze_rod","cooking/time_boats","cooking/time_coal",
  "cooking/time_coal_block","cooking/time_dried_kelp_block","cooking/time_dry_plants","cooking/time_hanging_signs","cooking/time_lava_bucket","cooking/time_roots","cooking/time_wood_blocks","cooking/time_wood_items_extra_small","cooking/time_wood_items_large","cooking/time_wood_items_small","cooking/time_wood_slabs","cooking/time_wool",
  "cooking/time_wool_carpets","cooking/time_wool_slabs"
];
const CMD_PREDICATE_IDS = [
  "block/fast_cooking","tool/can_shear","tool/can_silk_touch"
];
const CMD_SEL_PROPS = ['advancements', 'distance', 'dx', 'dy', 'dz', 'gamemode', 'level', 'limit', 'name', 'nbt', 'predicate', 'scores', 'sort', 'tag', 'team', 'type', 'x', 'x_rotation', 'y', 'y_rotation', 'z'];
const CMD_ENTITY_TYPES = () => [...new Set([...CMD_MOBS(), 'area_effect_cloud', 'armor_stand', 'arrow', 'experience_orb', 'item', 'item_frame', 'lightning_bolt', 'player', 'painting', 'snowball', 'spectral_arrow', 'trident', 'villager'])];
const CMD_BLOCK_ENTITIES = new Set(['barrel', 'beacon', 'bee_nest', 'beehive', 'blast_furnace', 'brewing_stand', 'calibrated_sculk_sensor', 'campfire', 'chest', 'chiseled_bookshelf',
  'command_block', 'conduit', 'crafter', 'decorated_pot', 'dispenser', 'dropper', 'enchanting_table', 'ender_chest', 'furnace', 'hopper', 'jigsaw', 'jukebox',
  'lectern', 'mob_spawner', 'note_block', 'potted_plant', 'sign', 'smoker', 'soul_campfire', 'structure_block', 'suspicious_gravel', 'suspicious_sand', 'test_block',
  'test_instance_block', 'trapped_chest', 'trial_spawner', 'vault']);

// ---- descriptors for argument kinds --------------------------------------------------------
const NONE = { none: true };
const SEL = { sel: true };
const TIMEARG = { time: true };
const BLOCKARG = { block: true };
const RES = (ids) => ({ res: ids });
const SEL_RES = () => ({ sel: true });
// a coordinate argument is one argument that takes 1-3 words; repeat the same descriptor object
// so the engine can find where the coordinate sequence starts (each call makes a fresh object)
function coords3(kind) { const d = { coord: kind || 'pos' }; return [d, d, d]; }
function coords2(kind) { const d = { coord: kind || 'vec2' }; return [d, d]; }

function resId(id) { id = String(id); return id.includes(':') ? id : 'minecraft:' + id; }
// vanilla SharedSuggestionProvider.matchesSubStr: matches at the start of any . _ / separated part
function resSubMatch(pattern, input) {
  let index = 0;
  while (!input.startsWith(pattern, index)) {
    let next = -1;
    for (let i = index; i < input.length; i++) if (input[i] === '.' || input[i] === '_' || input[i] === '/') { next = i + 1; break; }
    if (next < 0) return false;
    index = next;
  }
  return true;
}
function resMatches(q, full) {
  const c = String(q).toLowerCase(), id = full.toLowerCase();
  if (c.includes(':')) return resSubMatch(c, id);
  return resSubMatch(c, 'minecraft') || resSubMatch(c, id.slice(10));
}
function filterRes(ids, q) { return ids.map(resId).filter((id) => resMatches(q, id)); }
function sortLocale(a, b) { const x = a.toLowerCase(), y = b.toLowerCase(); return x < y ? -1 : x > y ? 1 : 0; }
// Brigadier SuggestionsBuilder: dedupe + sort compareToIgnoreCase. ChatScreen.sortSuggestions then
// moves suggestions whose text (or minecraft:+text) starts with the typed word to the front.
function buildResult(cands, opt) {
  opt = opt || {};
  const list = [];
  const seen = new Set();
  for (const c of cands || []) { if (typeof c !== 'string' || !c) continue; if (seen.has(c)) continue; seen.add(c); list.push(c); }
  list.sort(sortLocale);
  const lw = String(opt.lastWord || '').toLowerCase();
  if (lw) {
    const first = [], rest = [];
    for (const c of list) { const lc = c.toLowerCase(); if (lc.startsWith(lw) || lc.startsWith('minecraft:' + lw)) first.push(c); else rest.push(c); }
    list.length = 0; list.push(...first, ...rest);
  }
  return { list, at: opt.at == null ? 0 : opt.at, end: opt.end == null ? opt.at : opt.end, usage: opt.usage || null };
}

// ---- command argument specs ------------------------------------------------------------------
// [name, usage, description, args-per-word, customSuggester?]
// choices: array of strings; function(g, argsDone) -> array/descriptor; descriptor (coords, sel, block, time, res, none)
const localSpecs = [
  ['advancement', '/advancement <grant|revoke> <目标> <only|from|until|through|everything> …', '授予或撤销进度',
    [['grant', 'revoke'], SEL, (g, a) => (a[0] === 'grant' || a[0] === 'revoke') ? ['everything', 'from', 'only', 'through', 'until'] : [],
      (g, a) => (a[2] === 'only' || a[2] === 'from' || a[2] === 'until' || a[2] === 'through') ? RES(() => (typeof ADVANCEMENTS !== 'undefined' ? Object.keys(ADVANCEMENTS) : [])) : [], NONE]],
  ['attribute', '/attribute <目标> <属性> get|base|modifier …', '查看或设置实体属性',
    [SEL, RES(CMD_ATTRIBUTES), ['base', 'get', 'modifier'],
      (g, a) => a[2] === 'base' ? ['get', 'reset', 'set'] : a[2] === 'modifier' ? ['add', 'remove', 'value'] : [],
      (g, a) => a[2] === 'modifier' && a[3] === 'value' ? ['get'] : [],
      NONE,
      (g, a) => a[2] === 'modifier' && a[3] === 'add' ? ['add_multiplied_base', 'add_multiplied_total', 'add_value'] : []]],
  ['bossbar', '/bossbar <add|get|list|remove|set> …', '创建和管理 Boss 条',
    [['add', 'get', 'list', 'remove', 'set'], (g, a) => a[0] === 'add' || a[0] === 'list' ? [] : [...(g && g.bossBars ? Object.keys(g.bossBars) : [])],
      (g, a) => a[0] === 'set' ? ['color', 'max', 'name', 'players', 'style', 'value', 'visible'] : a[0] === 'get' ? ['max', 'players', 'value', 'visible'] : [],
      (g, a) => a[2] === 'color' ? ['blue', 'green', 'pink', 'purple', 'red', 'white', 'yellow'] : a[2] === 'style' ? ['notched_10', 'notched_12', 'notched_20', 'notched_6', 'progress'] : a[2] === 'visible' ? ['false', 'true'] : a[2] === 'players' ? SEL : [], NONE]],
  ['clear', '/clear [目标] [物品] [最大数量]', '清除物品栏里的物品', [SEL, ITEMARG, NONE]],
  ['clone', '/clone [from <维度>] <起点 x y z> <终点 x y z> [to <维度>] <目标 x y z> [strict] [replace [过滤]|masked|filtered <过滤>] [force|move|normal]', '复制区域', [], (g, ctx) => cloneSuggest(g, ctx)],
  ['compute', '/compute <default|block|entity> <float|integer> …', '计算算式（26.3 原版命令）', [], (g, ctx) => computeSuggest(g, ctx)],
  ['damage', '/damage <目标> <伤害> [at <位置>|by <实体> [from <实体>]]', '对实体造成伤害',
    [SEL, NONE, ['at', 'by'], (g, a) => a[2] === 'at' ? (coords3('pos')[0]) : a[2] === 'by' ? SEL : [], (g, a) => a[2] === 'by' ? ['from'] : [], (g, a) => a[2] === 'by' && a[4] === 'from' ? SEL : []],
   (g, ctx) => {
      // /damage needs a full coordinate group after 'at'; handle it here to keep the group intact
      const a = ctx.argsDone.map((t) => t.w);
      if (a[2] === 'at' && a.length >= 3) {
        const groupStart = 3;
        if (a.length <= groupStart + 2) return coordResult(g, 'pos', ctx, groupStart);
      }
      return null;
    }],
  ['data', '/data <block|entity|storage> …', '查看或修改方块、实体或存储的 NBT 数据',
    [], (g, ctx) => dataSuggest(g, ctx)],
  ['datapack', '/datapack <create|disable|enable|list> …', '查看或开关数据包', [], (g, ctx) => datapackSuggest(g, ctx)],
  ['debug', '/debug <function|start|stop>', '原版调试命令', []],
  ['defaultgamemode', '/defaultgamemode <模式>', '设置新玩家的默认游戏模式', [CMD_MODES]],
  ['dialog', '/dialog <clear|show> …', '显示或清除对话框（26.3 原版命令）', [], (g, ctx) => dialogSuggest(g, ctx)],
  ['difficulty', '/difficulty [难度]', '查看或设置难度', [['easy', 'hard', 'normal', 'peaceful']]],
  ['effect', '/effect <give|clear> <目标> [效果] [秒数|infinite] [等级] [隐藏粒子]', '给予或清除状态效果',
    [['clear', 'give'], SEL, RES(CMD_EFFECTS), (g, a) => a[0] === 'give' ? ['infinite'] : [], NONE,
      (g, a) => a[0] === 'give' ? ['false', 'true'] : []]],
  ['enchant', '/enchant <目标> <魔咒> [等级]', '给手上的物品附魔', [SEL, RES(CMD_ENCH), NONE]],
  ['execute', '/execute as|at|positioned|rotated|facing|align|anchored|in|if|unless|store … run <命令>', '链式执行命令（条件、坐标、store 等）', []],
  ['experience', '/experience <add|set|query> <目标> [数量] [points|levels]', '给予、设置或查询经验（/xp 同义）',
    [['add', 'query', 'set'], SEL, (g, a) => a[0] === 'query' ? ['levels', 'points'] : NONE, (g, a) => a[0] === 'query' ? [] : ['levels', 'points']]],
  ['fetchprofile', '/fetchprofile <entity|id|name> …', '获取玩家档案（26.3 原版命令）', [], (g, ctx) => fetchprofileSuggest(g, ctx)],
  ['fill', '/fill <起点 x y z> <终点 x y z> <方块> [destroy|hollow|keep|outline|replace [过滤]]', '填充区域（最多 32768 格）',
    [...coords3('pos'), ...coords3('pos'), BLOCKARG, ['destroy', 'hollow', 'keep', 'outline', 'replace', 'strict'], (g, a) => a[6] === 'replace' ? BLOCKARG : []]],
  ['fillbiome', '/fillbiome <起点 x y z> <终点 x y z> <群系> [replace [过滤]]', '填充生物群系', [], (g, ctx) => fillbiomeSuggest(g, ctx)],
  ['forceload', '/forceload <add|query|remove> <x z> [x z]', '强制加载区块', [], (g, ctx) => forceloadSuggest(g, ctx)],
  ['function', '/function <命名空间>:<路径> [arguments|with …]', '执行数据包里的函数', [], (g, ctx) => functionSuggest(g, ctx)],
  ['gamemode', '/gamemode <模式> [目标]', '切换游戏模式', [CMD_MODES, SEL]],
  ['gamerule', '/gamerule <规则> [值]', '查看或修改游戏规则', [], (g, ctx) => gameruleSuggest(g, ctx)],
  ['give', '/give <目标> <物品> [数量]', '给予物品', [SEL, ITEMARG, NONE]],
  ['help', '/help', '打开这个命令列表', []],
  ['item', '/item <modify|replace|fill|override> <block|entity> <目标> <槽位> …', '修改或替换物品栏 / 容器中的物品', [], (g, ctx) => itemCmdSuggest(g, ctx)],
  ['kick', '/kick <玩家> [原因]', '移出房间里的玩家', [SEL, NONE]],
  ['kill', '/kill [目标]', '杀死实体', [SEL]],
  ['list', '/list', '在线玩家', []],
  ['locate', '/locate <structure|biome|poi> <名称>', '查找最近的结构 / 群系 / POI', [], (g, ctx) => locateSuggest(g, ctx)],
  ['loot', '/loot <give|insert|replace|spawn> … <fish|loot|kill|mine> …', '生成战利品表', [], (g, ctx) => lootSuggest(g, ctx)],
  ['me', '/me <动作>', '以第三人称说话', [NONE]],
  ['msg', '/msg <玩家> <消息>', '悄悄话', [SEL, NONE]],
  ['particle', '/particle <粒子> [x y z] [dx dy dz] [速度] [数量] [force|normal] [目标]', '显示粒子',
    [RES(() => Object.keys(CMD_PARTICLES)), ...coords3('vec'), ...coords3('vec'), NONE, NONE, ['force', 'normal'], SEL]],
  ['place', '/place <feature|jigsaw|structure|template> …', '放置结构或特征', [], (g, ctx) => placeSuggest(g, ctx)],
  ['playsound', '/playsound <声音> [来源] [目标] [x y z] [音量] [音调] [最小音量]', '播放声音',
    [RES(() => Object.keys(SOUND_EVENTS || {})), CMD_SOUND_SOURCES, SEL, ...coords3('vec'), NONE, NONE, NONE],
    (g, ctx) => {
      const a = ctx.argsDone.map((t) => t.w);
      if (a.length >= 3 && a.length <= 5 && !/^(?:master|music|record|weather|block|hostile|neutral|player|ambient|voice)$/.test(a[1] || '')) return null;
      if (a.length >= 3 && a.length <= 5) return coordResult(g, 'vec', ctx, 3);
      return null;
    }],
  ['posteffect', '/posteffect <add|clear|list|remove> …', '后处理效果（26.3 原版命令）', [], (g, ctx) => posteffectSuggest(g, ctx)],
  ['random', '/random <reset|roll|value> …', '生成随机数', [], (g, ctx) => randomSuggest(g, ctx)],
  ['recipe', '/recipe <give|take> <目标> <*|配方>', '解锁或锁定配方（26.3 原版命令）', [], (g, ctx) => recipeSuggest(g, ctx)],
  ['reload', '/reload', '重新加载数据包与资源', []],
  ['return', '/return <fail|run <命令>>', '从函数中返回（26.3 原版命令）', [], (g, ctx) => returnSuggest(g, ctx)],
  ['ride', '/ride <目标> <dismount|mount <载具>>', '骑乘实体', [SEL, ['dismount', 'mount'], (g, a) => a[1] === 'mount' ? SEL : []]],
  ['rotate', '/rotate <实体> <facing …|偏航 俯仰>', '旋转实体（26.3 原版命令）', [], (g, ctx) => rotateSuggest(g, ctx)],
  ['say', '/say <消息>', '向所有人说话', [NONE]],
  ['schedule', '/schedule <function < [append|replace]|clear <函数>>', '计划执行函数',
    [['clear', 'function'], (g, a) => {
      if (a[0] === 'clear') {
        const ids = [];
        for (const sc of (g && g.scheduled) || []) {
          const m = /^\s*(?:minecraft:)?function\s+(\S+)/.exec(sc && sc.cmd || '');
          if (m && !ids.includes(m[1])) ids.push(m[1]);
        }
        return { res: ids };
      }
      return { res: () => (typeof DataPacks !== 'undefined' && DataPacks.names ? DataPacks.names() : []) };
    }, TIMEARG, ['append', 'replace']]],
  ['scoreboard', '/scoreboard <objectives|players|operation> …', '计分板：计分项、分数与侧边栏', [], (g, ctx) => scoreboardSuggest(g, ctx)],
  ['seed', '/seed', '显示世界种子', []],
  ['setblock', '/setblock <x y z> <方块> [destroy|keep|replace|strict]', '放置方块，可带状态：oak_stairs[facing=east]', [...coords3('pos'), BLOCKARG, ['destroy', 'keep', 'replace', 'strict']]],
  ['setworldspawn', '/setworldspawn [x y z] [角度]', '设置世界重生点', [...coords3('pos'), NONE]],
  ['spawnpoint', '/spawnpoint [目标] [x y z] [角度]', '设置重生点', [SEL, ...coords3('pos'), NONE]],
  ['spectate', '/spectate [目标] [玩家]', '旁观实体', [SEL, SEL]],
  ['spreadplayers', '/spreadplayers <中心 x z> <距离> <最大范围> [under <最大高度>] <respectTeams> <目标>', '把实体分散到区域内', [], (g, ctx) => spreadSuggest(g, ctx)],
  ['stopsound', '/stopsound <目标> [来源] [声音]', '停止播放声音', [SEL, ['*', ...CMD_SOUND_SOURCES], RES(() => Object.keys(SOUND_EVENTS || {}))]],
  ['stopwatch', '/stopwatch <create|query|remove|restart> …', '秒表（26.3 原版命令）', [], (g, ctx) => stopwatchSuggest(g, ctx)],
  ['summon', '/summon <实体> [x y z] [NBT]', '生成实体（含 lightning_bolt、tnt）', [RES(CMD_ENTITY_TYPES), ...coords3('pos'), NONE],
    (g, ctx) => {
      const a = ctx.argsDone.map((t) => t.w);
      if (a.length >= 1 && a.length <= 3) return coordResult(g, 'vec', ctx, 1);
      return null;
    }],
  ['swing', '/swing [目标] [mainhand|offhand] [动画] [时长]', '挥手动画（26.3 原版命令）', [], (g, ctx) => swingSuggest(g, ctx)],
  ['tag', '/tag <目标> <add|remove|list> [标签]', '给实体加标签（选择器 tag= 可用）', [SEL, ['add', 'list', 'remove'], NONE]],
  ['team', '/team <add|empty|join|leave|list|modify|remove> …', '队伍与成员',
    [['add', 'empty', 'join', 'leave', 'list', 'modify', 'remove'],
      (g, a) => a[0] === 'leave' ? SEL : a[0] === 'list' ? (g && g.teams ? Object.keys(g.teams) : []) : a[0] === 'add' ? [] : (g && g.teams ? Object.keys(g.teams) : []),
      (g, a) => a[0] === 'join' ? SEL : a[0] === 'modify' ? ['collisionRule', 'color', 'deathMessageVisibility', 'displayName', 'friendlyFire', 'nametagVisibility', 'prefix', 'seeFriendlyInvisibles', 'suffix'] : [],
      (g, a) => a[0] === 'modify' && a[2] === 'color' ? ['aqua', 'black', 'blue', 'dark_aqua', 'dark_blue', 'dark_gray', 'dark_green', 'dark_purple', 'dark_red', 'gold', 'gray', 'green', 'light_purple', 'red', 'reset', 'white', 'yellow']
        : a[0] === 'modify' && (a[2] === 'friendlyFire' || a[2] === 'seeFriendlyInvisibles') ? ['false', 'true']
        : a[0] === 'modify' && (a[2] === 'nametagVisibility' || a[2] === 'deathMessageVisibility') ? ['always', 'hideForOtherTeams', 'hideForOwnTeam', 'never']
        : a[0] === 'modify' && a[2] === 'collisionRule' ? ['always', 'never', 'pushOtherTeams', 'pushOwnTeam'] : [],
      NONE]],
  ['tellraw', '/tellraw <目标> <JSON 文本>', '发送 JSON 格式的消息', [SEL, NONE]],
  ['test', '/test <run|runmultiple|runthese|runclosest|runthat|runfailed|verify|locate|resetclosest|resetthese|resetthat|clearthat|clearthese|clearall|stop|pos|create> …', '原版 GameTest 测试命令（26.4.1，网页版内置自测用例）', [], (g, ctx) => testSuggest(g, ctx)],
  ['tick', '/tick <freeze|query|rate|sprint|step|unfreeze> …', '控制游戏刻', [], (g, ctx) => tickSuggest(g, ctx)],
  ['time', '/time <set|add|query|pause|resume|rate|of> …', '设置或查询世界时间', []],
  ['title', '/title <目标> <title|subtitle|actionbar|clear|reset|times> …', '在屏幕上显示标题',
    [SEL, ['actionbar', 'clear', 'reset', 'subtitle', 'times', 'title'],
      (g, a) => a[1] === 'times' ? TIMEARG : NONE,
      (g, a) => a[1] === 'times' ? TIMEARG : NONE,
      (g, a) => a[1] === 'times' ? TIMEARG : NONE]],
  ['trigger', '/trigger <计分项> [add|set] [值]', '触发计分项', [(g) => (g && g.scoreboard ? Object.keys(g.scoreboard.objectives || {}) : []), ['add', 'set'], NONE]],
  ['waypoint', '/waypoint <list|modify> …', '路径点（26.3 原版命令）', [], (g, ctx) => waypointSuggest(g, ctx)],
  ['weather', '/weather <clear|rain|thunder> [时长]', '设置天气', [['clear', 'rain', 'thunder'], TIMEARG]],
  ['worldborder', '/worldborder <add|center|damage|get|set|warning> …', '世界边界',
    [['add', 'center', 'damage', 'get', 'set', 'warning'],
      (g, a) => a[0] === 'damage' ? ['amount', 'buffer'] : a[0] === 'warning' ? ['distance', 'time'] : [],
      NONE, NONE],
    (g, ctx) => {
      const a = ctx.argsDone.map((t) => t.w);
      if (a[0] === 'center' && a.length >= 1 && a.length <= 2) return coordResult(g, 'vec2', ctx, 1);
      if (a[0] === 'set' || a[0] === 'add') {
        if (a.length === 2) return timeResult(g, ctx, 2);
        if (a.length === 1) return null;
      }
      if (a[0] === 'warning' && a[1] === 'time') {
        if (a.length === 2) return timeResult(g, ctx, 2);
        if (a.length === 3) return timeResult(g, ctx, 3);
      }
      return null;
    }],
  ['publish', '/publish [允许作弊] [端口]', '对局域网开放世界', [['false', 'true'], NONE]],
  ['unpublish', '/unpublish', '停止局域网分享', []],
  // project-specific extras (not vanilla command names)
  ['tpdim', '/tpdim <维度>', '直接前往某个维度（也可填数据包自定义维度，如 opusmc:aurora_hall）', [(g, a) => ({ res: ['overworld', 'nether', 'end'].concat(typeof DataPacks !== 'undefined' && DataPacks.dimensions ? Object.keys(DataPacks.dimensions) : []) })]],
  ['save', '/save', '立即保存世界', []],
];

// on a server: vanilla's commands (the server decides permissions); hide our custom-only commands
const NET_HIDDEN = new Set(['tpdim', 'save', 'publish', 'unpublish']);
const CMDS_LOCAL = localSpecs;
const CMDS_NET = localSpecs.filter((s) => !NET_HIDDEN.has(s[0]));
// aliases are real vanilla redirects (plus the single-player /gm and /dimension shorthands)
const CMD_ALIASES_LOCAL = {
  gm: 'gamemode', tp: 'teleport', xp: 'experience', tell: 'msg', w: 'msg', tm: 'teammsg', dimension: 'tpdim',
};
const CMD_ALIASES_NET = { tp: 'teleport', xp: 'experience', tell: 'msg', w: 'msg', tm: 'teammsg' };
const CMD_ALIASES = { local: CMD_ALIASES_LOCAL, net: CMD_ALIASES_NET };
// teleport is canonical but not in localSpecs above (it shares tp's custom suggester)
localSpecs.push(['teleport', '/teleport <目标> <x y z | 目标实体> [偏航 俯仰]', '传送（~ 相对位置，^ 视线方向的局部坐标）', []]);
localSpecs.push(['teammsg', '/teammsg <消息>', '发送队伍消息', [NONE]]);
localSpecs.sort((a, b) => sortLocale(a[0], b[0]));
// rebuild net list after adding teleport/teammsg
CMDS_NET.length = 0;
for (const s of localSpecs) if (!NET_HIDDEN.has(s[0])) CMDS_NET.push(s);

const cmdList = (g) => (g && g.net ? CMDS_NET : CMDS_LOCAL);
function cmdEntries(g) {
  const cmds = cmdList(g), aliases = g && g.net ? CMD_ALIASES_NET : CMD_ALIASES_LOCAL;
  const byName = new Map();
  for (const s of cmds) byName.set(s[0], s);
  for (const k in aliases) if (!byName.has(k) && byName.has(aliases[k])) byName.set(k, byName.get(aliases[k]));
  return { cmds, byName, names: [...byName.keys()] };
}

// ---- tokenising -----------------------------------------------------------------------------
function cmdTokens(text) {
  const out = []; let i = 0;
  while (i < text.length) {
    while (i < text.length && text[i] === ' ') i++;
    if (i >= text.length) break;
    const start = i; let q = null;
    while (i < text.length) { const ch = text[i]; if (q) { if (ch === q) q = null; } else if (ch === '"' || ch === "'") q = ch; else if (ch === ' ') break; i++; }
    out.push({ w: text.slice(start, i), s: start, e: i });
  }
  if (text.endsWith(' ')) out.push({ w: '', s: text.length, e: text.length });
  return out;
}
function tokenEndAt(text, pos) {
  let e = pos;
  while (e < text.length && text[e] !== ' ') e++;
  return e;
}

// ---- block states ----------------------------------------------------------------------------
const BLOCK_STATE_CACHE = {};
function blockStateProps(key) {
  if (BLOCK_STATE_CACHE[key]) return BLOCK_STATE_CACHE[key];
  const id = BID[key], b = id !== undefined ? BLOCKS[id] : null;
  const props = new Map();
  if (!b) return (BLOCK_STATE_CACHE[key] = props);
  const add = (k, v) => { if (!props.has(k)) props.set(k, []); const a = props.get(k); v = String(v); if (!a.includes(v)) a.push(v); };
  if (b.states) for (const st of b.states) for (const k in st) add(k, st[k]);
  if (!b.states && typeof vanillaState === 'function') for (let m = 0; m < 64; m++) {
    try { const vs = vanillaState(b, m, null); for (const k in vs.p) add(k, vs.p[k]); } catch (e) { }
  }
  if (b.stairs) { for (const f of ['east', 'west', 'north', 'south']) add('facing', f); for (const h of ['bottom', 'top']) add('half', h);
    for (const s of ['straight', 'inner_left', 'inner_right', 'outer_left', 'outer_right']) add('shape', s); }
  if (b.slab) for (const t of ['bottom', 'top', 'double']) add('type', t);
  if (b.axis) for (const a of ['x', 'y', 'z']) add('axis', a);
  if (b.facing) for (const f of ['east', 'west', 'north', 'south']) add('facing', f);
  if (b.waterlogged) { add('waterlogged', 'true'); add('waterlogged', 'false'); }
  if (b.door) { add('half', 'lower'); add('half', 'upper'); add('hinge', 'left'); add('hinge', 'right'); add('open', 'true'); add('open', 'false'); }
  if (b.trapdoor) { add('open', 'true'); add('open', 'false'); }
  for (const k of props.keys()) props.get(k).sort();
  return (BLOCK_STATE_CACHE[key] = props);
}
// unlike the old helper this follows BlockStateParser: ']' and ',' are separate suggestions at the
// cursor, values are never rewritten as "value]" (which broke vanilla's Tab flow)
function entityArgSuggest(g, ctx, usage) {
  const curTok = ctx.before.slice(ctx.cur.s, ctx.cursor);
  if (curTok.startsWith('@')) {
    if (curTok.includes('[')) {
      const r = selectorSuggestToken(g, curTok, ctx.cur.s, ctx.cursor, ctx.curEnd);
      if (r) return { ...r, usage };
    }
    if (CMD_SEL.includes(curTok)) return { ...buildResult(['['], { at: ctx.cursor, end: ctx.cursor, usage, lastWord: '' }), usage };
    return { ...selectorBaseSuggest(g, ctx.cur.q, ctx.cur.s, ctx.curEnd, ctx.cur.q), usage };
  }
  return { ...selectorBaseSuggest(g, ctx.cur.q, ctx.cur.s, ctx.curEnd, ctx.cur.q), usage };
}
function blockStateSuggest(g, tok, tokStartAbs, cursorAbs, tokenEndAbs) {
  const lb = tok.indexOf('[');
  const before = (lb >= 0 ? tok.slice(0, lb) : tok);
  const key = before.replace(/^minecraft:/i, '');
  const b = BID[key] !== undefined ? BLOCKS[BID[key]] : null;
  if (!b) return null;
  const inside = lb >= 0 ? tok.slice(lb + 1) : null;
  if (lb < 0) {
    const low = tok.toLowerCase();
    if (low === key.toLowerCase() || low === ('minecraft:' + key).toLowerCase()) {
      const props = blockStateProps(key), list = [];
      if (props.size) list.push('[');
      if (CMD_BLOCK_ENTITIES.has(key)) list.push('{');
      return buildResult(list, { at: cursorAbs, end: cursorAbs, lastWord: '' });
    }
    return null;
  }
  if (inside.includes(']')) return null;
  const props = blockStateProps(key);
  if (!props.size) return buildResult([], { at: cursorAbs, end: cursorAbs, lastWord: '' });
  const segs = inside.split(','), used = new Set(segs.slice(0, -1).map((s) => s.split('=')[0].trim()));
  const cur = segs[segs.length - 1];
  const segStartAbs = tokStartAbs + lb + 1 + (inside.length - cur.length);
  if (cur.includes('=')) {
    const eq = cur.indexOf('='), prop = cur.slice(0, eq).trim(), rawVal = cur.slice(eq + 1);
    const q = rawVal.trim(), ql = q.toLowerCase();
    const valStartAbs = segStartAbs + eq + 1 + (rawVal.length - rawVal.trimStart().length);
    const vals = props.get(prop) || [];
    const exact = vals.find((v) => v.toLowerCase() === ql);
    if (exact !== undefined && ql !== '' && q === exact) {
      const list = [']'];
      if ([...props.keys()].some((p) => p !== prop && !used.has(p))) list.push(',');
      return buildResult(list, { at: cursorAbs, end: cursorAbs, lastWord: '' });
    }
    const cands = vals.filter((v) => v.toLowerCase().startsWith(ql) && v !== q);
    return buildResult(cands, { at: valStartAbs, end: cursorAbs, lastWord: '' });
  }
  const q = cur.trim(), ql = q.toLowerCase();
  if (q) {
    const exactProp = [...props.keys()].find((p) => p.toLowerCase() === ql && !used.has(p));
    if (exactProp) return buildResult(['='], { at: cursorAbs, end: cursorAbs, lastWord: '' });
  }
  const cands = [];
  if (!q) cands.push(']');
  for (const p of props.keys()) if (!used.has(p) && p.toLowerCase().startsWith(ql)) cands.push(p + '=');
  return buildResult(cands, { at: segStartAbs, end: cursorAbs, lastWord: '' });
}
function blockStateSuggestOld(last, at) {
  const r = blockStateSuggest(null, last, at, at + last.length, at + last.length);
  return r ? { ...r, usage: null, tight: true } : null;
}

// ---- entity selectors -------------------------------------------------------------------------
// EntitySelectorParser suggestions: base selectors, '[' after an exact selector, option names + '=',
// resource ids in type=, bool/enum values, '=' after an exact option name, ','/']' after values.
function selectorSuggestToken(g, tok, tokStartAbs, cursorAbs, tokenEndAbs) {
  const lb = tok.indexOf('[');
  if (lb < 0) {
    if (CMD_SEL.includes(tok)) return buildResult(['['], { at: cursorAbs, end: cursorAbs, lastWord: '' });
    return null;
  }
  const inside = tok.slice(lb + 1);
  if (inside.includes(']')) return null;
  const segs = inside.split(','), used = new Set(segs.slice(0, -1).map((s) => s.split('=')[0].trim()));
  const cur = segs[segs.length - 1];
  const segStartAbs = tokStartAbs + lb + 1 + (inside.length - cur.length);
  if (cur.includes('=')) {
    const eq = cur.indexOf('='), prop = cur.slice(0, eq).trim(), rawVal = cur.slice(eq + 1);
    const q = rawVal.trim(), ql = q.toLowerCase();
    const valStartAbs = segStartAbs + eq + 1 + (rawVal.length - rawVal.trimStart().length);
    let cands = [], exactVals = null;
    const neg = q.startsWith('!'); const nq = neg ? q.slice(1) : q, nql = nq.toLowerCase();
    if (prop === 'type') {
      const ids = CMD_ENTITY_TYPES().map(resId);
      exactVals = ids.map((id) => (neg ? '!' : '') + id);
      cands = ids.filter((id) => resMatches(nq, id)).map((id) => (neg ? '!' : '') + id);
    } else if (prop === 'gamemode') {
      exactVals = CMD_MODES.slice(); cands = CMD_MODES.filter((v) => v.toLowerCase().startsWith(ql) && v !== q);
    } else if (prop === 'sort') {
      exactVals = ['arbitrary', 'furthest', 'nearest', 'random']; cands = exactVals.filter((v) => v.toLowerCase().startsWith(ql) && v !== q);
    } else if (prop === 'level' || prop === 'limit' || prop === 'distance' || prop === 'x' || prop === 'y' || prop === 'z' || prop === 'dx' || prop === 'dy' || prop === 'dz' || prop === 'x_rotation' || prop === 'y_rotation') {
      exactVals = null; cands = [];
    } else if (prop === 'team') {
      const teams = (g && g.teams) ? Object.keys(g.teams) : [];
      exactVals = teams; cands = teams.filter((v) => v.toLowerCase().startsWith(ql) && v !== q);
    }
    if (exactVals && exactVals.some((v) => v.toLowerCase() === ql && ql !== '')) {
      return buildResult([',', ']'], { at: cursorAbs, end: cursorAbs, lastWord: '' });
    }
    return buildResult(cands, { at: valStartAbs, end: cursorAbs, lastWord: '' });
  }
  const q = cur.trim(), ql = q.toLowerCase();
  if (q) {
    const exact = CMD_SEL_PROPS.find((p) => p.toLowerCase() === ql && !used.has(p));
    if (exact) return buildResult(['='], { at: cursorAbs, end: cursorAbs, lastWord: '' });
  }
  const cands = [];
  if (!q) cands.push(']');
  for (const p of CMD_SEL_PROPS) if (!used.has(p) && p.startsWith(ql)) cands.push(p + '=');
  return buildResult(cands, { at: segStartAbs, end: cursorAbs, lastWord: '' });
}
function selectorBaseSuggest(g, q, at, end, lastWord) {
  const cands = CMD_SEL.filter((s) => s.toLowerCase().startsWith(q.toLowerCase()) && s !== q);
  return buildResult(cands, { at, end, lastWord });
}
function selectorSuggest(g, last, at) {
  const r = last.startsWith('@') && last.includes('[') ? selectorSuggestToken(g, last, at, at + last.length, at + last.length) : null;
  return r ? { ...r, usage: '/@e[type=…]', tight: true } : null;
}

// ---- coordinates (SharedSuggestionProvider.suggestCoordinates) ------------------------------
function coordDefaults(g, kind) {
  const t = g && g.target && g.target.pos ? g.target : null;
  const minY = (g && g.world && g.world.minY) || 0;
  if (kind === 'pos') {
    if (t) return [String(Math.floor(t.pos[0])), String(Math.floor(t.pos[1] + minY)), String(Math.floor(t.pos[2]))];
    return ['~', '~', '~'];
  }
  if (kind === 'vec') {
    if (t && t.point) return [Number(t.point[0]).toFixed(2), Number(t.point[1] + minY).toFixed(2), Number(t.point[2]).toFixed(2)];
    return ['~', '~', '~'];
  }
  if (kind === 'vec2' || kind === 'col') {
    if (t) return [String(Math.floor(t.pos[0])), String(Math.floor(t.pos[2]))];
    return ['~', '~'];
  }
  return ['~', '~'];
}
// SharedSuggestionProvider.suggestCoordinates 会把候选交给 Commands.createValidator(this::parse)，
// 当前已输入的非坐标前缀 (例如字母或非法字符) 会让整条候选被滤掉，不能凭空拼出 "a ~"。
function coordFieldValid(f, integer, local) {
  if (!f) return false;
  const num = '[+-]?(?:\\d+\\.?\\d*|\\.\\d+)(?:[eE][+-]?\\d+)?';
  if (local) return new RegExp('^\\^' + (integer ? '\\d*' : '((?:' + num + ')?)') + '$').test(f);
  if (f[0] === '~') return new RegExp('^~' + (integer ? '(?:[+-]?\\d+)?' : '(?:' + num + ')?') + '$').test(f);
  if (f[0] === '^') return false;
  return new RegExp('^' + (integer ? '[+-]?\\d+' : num) + '$').test(f);
}
function coordCandidateValid(str, kind, local) {
  const parts = String(str).split(' ');
  const dims = (kind === 'vec2' || kind === 'col') ? 2 : 3;
  if (parts.length !== dims) return false;
  const integer = kind === 'pos' || kind === 'col';
  return parts.every((f) => coordFieldValid(f, integer, local));
}
function coordSuggestRaw(g, kind, currentInput, seqStartAbs, cursorAbs, usage) {
  const dims = (kind === 'vec2' || kind === 'col') ? 2 : 3;
  const local = currentInput.startsWith('^');
  let c = local ? ['^', '^', '^'] : coordDefaults(g, kind);
  if (dims === 2) c = c.slice(0, 2); else c = c.slice(0, 3);
  const result = [];
  const validFull = (arr) => coordCandidateValid(arr.join(' '), kind, local);
  if (!currentInput || !currentInput.trim()) {
    if (validFull(c)) {
      if (dims === 2) { result.push(c[0], c[0] + ' ' + c[1]); }
      else { result.push(c[0], c[0] + ' ' + c[1], c[0] + ' ' + c[1] + ' ' + c[2]); }
    }
  } else {
    // vanilla: fields = currentInput.split(" ") (Java split drops trailing empties)
    const fields = currentInput.replace(/ +$/, '').split(' ');
    if (fields.length === 1) {
      if (dims === 2) {
        const full = [fields[0], c[1]];
        if (validFull(full)) result.push(full.join(' '));
      } else {
        const full = [fields[0], c[1], c[2]];
        if (validFull(full)) { result.push(fields[0] + ' ' + c[1]); result.push(full.join(' ')); }
      }
    } else if (fields.length === 2 && dims === 3) {
      const full = [fields[0], fields[1], c[2]];
      if (validFull(full)) result.push(full.join(' '));
    }
  }
  return buildResult(result, { at: seqStartAbs, end: cursorAbs, usage, lastWord: '' });
}
// current context object is filled by cmdSuggest: {argsDone, cur, before, cursor, text, argIndex, ...}
function coordResult(g, kind, ctx, groupStart) {
  const args = ctx.argsDone;
  const firstTok = groupStart < args.length ? args[groupStart] : null;
  const seqStart = firstTok ? firstTok.s : ctx.cur.s;
  const currentInput = ctx.before.slice(seqStart, ctx.cursor);
  return coordSuggestRaw(g, kind, currentInput, seqStart, ctx.cursor, ctx.usage);
}
// TimeArgument: only after a numeric prefix does it suggest units d/s/t appended at the number end
function timeSuggestToken(g, tok, tokStartAbs, cursorAbs, usage) {
  const m = /^[+-]?(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?/.exec(tok);
  if (!m) return null;
  const unitStart = m[0].length;
  const rem = tok.slice(unitStart);
  const ql = rem.toLowerCase();
  const cands = ['d', 's', 't'].filter((u) => u.startsWith(ql) && u !== rem);
  const at = tokStartAbs + unitStart;
  return buildResult(cands, { at, end: cursorAbs, usage, lastWord: '' });
}
function timeResult(g, ctx, argIndex) {
  // argIndex is the word index of the TimeArgument; find token start
  const tok = ctx.argsDone[argIndex] || (ctx.argIndex === argIndex ? ctx.cur : null);
  if (!tok) return null;
  if (argIndex === ctx.argIndex) {
    // token being typed (or empty at cursor if trailing space)
    if (!tok.w && !ctx.cur.q) return null;
    return timeSuggestToken(g, ctx.before.slice(tok.s, ctx.cursor), tok.s, ctx.cursor, ctx.usage);
  }
  return null;
}

// ---- /time (26.3 clock tree) ------------------------------------------------------------------
function timeSuggest(g, ctx) {
  const a = ctx.argsDone.map((t) => t.w), idx = ctx.argIndex, q = ctx.cur.q;
  const usage = ctx.usage;
  // helper finishing with current word replacement
  const finish = (cands, opt) => buildResult(cands, { at: opt && opt.at != null ? opt.at : ctx.cur.s, end: opt && opt.end != null ? opt.end : ctx.curEnd, usage, lastWord: q });
  const finishRes = (ids) => buildResult(filterRes(ids, q), { at: ctx.cur.s, end: ctx.curEnd, usage, lastWord: q });
  // after /time of <clock> the same clock nodes follow; find offset
  let base = 0;
  if (a[0] === 'of') {
    if (idx === 1) return finishRes(CMD_CLOCKS);
    base = 2; // a[base] is next node after clock
  }
  const node = a[base];
  if (idx === base) {
    return finish(['add', 'of', 'pause', 'query', 'rate', 'resume', 'set']);
  }
  if (node === 'set') {
    if (idx === base + 1) {
      // TimeArgument (numeric units) and time-marker branch merged
      const tr = timeSuggestToken(g, ctx.before.slice(ctx.cur.s, ctx.cursor), ctx.cur.s, ctx.cursor, usage);
      const markers = filterRes(CMD_TIME_MARKERS, q);
      const list = [...markers];
      if (tr) list.push(...tr.list);
      // suggestion ranges differ (unit suggestions are appended after the number); markers replace word
      if (tr && tr.list.length) {
        const markerRes = buildResult(markers, { at: ctx.cur.s, end: ctx.curEnd, usage, lastWord: q });
        if (markerRes.list.length && /^\d/.test(q)) return tr; // numeric -> units only
        if (tr.list.length && !markerRes.list.length) return tr;
        if (tr.list.length && markerRes.list.length) {
          // both can't normally happen; return markers with units folded in (rare)
          return buildResult([...markerRes.list, ...tr.list], { at: ctx.cur.s, end: ctx.curEnd, usage, lastWord: q });
        }
        return tr;
      }
      return buildResult(markers, { at: ctx.cur.s, end: ctx.curEnd, usage, lastWord: q });
    }
    return finish([]);
  }
  if (node === 'add') {
    if (idx === base + 1) return timeResult(g, ctx, idx) || finish([]);
    return finish([]);
  }
  if (node === 'query') {
    if (idx === base + 1) {
      const extra = base === 0 ? ['gametime'] : [];
      return buildResult([...extra, 'time', ...filterRes(CMD_TIMELINES, q)].filter((v) => v !== q), { at: ctx.cur.s, end: ctx.curEnd, usage, lastWord: q });
    }
    if (idx === base + 2 && CMD_TIMELINES.map(resId).includes(resId(a[base + 1]))) return finish(['repetition']);
    return finish([]);
  }
  if (node === 'pause' || node === 'resume') return finish([]);
  if (node === 'rate') return finish([]);
  return finish([]);
}

// ---- /execute ---------------------------------------------------------------------------------
const EXEC_SUBS = ['align', 'anchored', 'as', 'at', 'facing', 'if', 'in', 'on', 'positioned', 'rotated', 'run', 'store', 'summon', 'unless'];
const EXEC_RELATIONS = ['attacker', 'controller', 'leasher', 'origin', 'owner', 'passengers', 'target', 'vehicle'];
const EXEC_HEIGHTMAPS = ['motion_blocking', 'motion_blocking_no_leaves', 'ocean_floor', 'world_surface'];
const EXEC_STORE_TYPES = ['byte', 'double', 'float', 'int', 'long', 'short'];
const EXEC_STORE_TARGETS = ['block', 'bossbar', 'entity', 'score', 'storage'];
const EXEC_IFS = ['biome', 'block', 'blocks', 'data', 'dimension', 'entity', 'function', 'items', 'loaded', 'predicate', 'score', 'stopwatch'];
function coordlike(w) { return /^[~^]/.test(w) || /^[+-]?(?:\d|\.\d)/.test(w); }
function executeSuggest(g, ctx, depth) {
  if (depth > 4) return { list: [], at: ctx.cur.s, end: ctx.curEnd, usage: ctx.usage };
  const before = ctx.before, cursor = ctx.cursor, cur = ctx.cur, q = cur.q, usage = ctx.usage;
  const args = ctx.argsDone;
  const toks = ctx.toks || [];
  let runIdx = -1;
  for (let k = 1; k < toks.length; k++) if (toks[k].w === 'run') { runIdx = k; break; }
  if (runIdx >= 0) {
    const runEnd = toks[runIdx].e;
    let subStart = runEnd;
    while (subStart < cursor && before[subStart] === ' ') subStart++;
    const rest = before.slice(subStart);
    if (!rest) {
      if (depth < 6) {
        const r = cmdSuggest(g, '/', depth + 1, 1);
        if (r) return { list: r.list, at: subStart, end: subStart, usage: r.usage || usage };
      }
      return { list: [], at: subStart, end: subStart, usage };
    }
    if (depth < 6) {
      const subText = '/' + rest;
      const r = cmdSuggest(g, subText, depth + 1, subText.length);
      if (r) return { list: r.list, at: subStart + r.at - 1, end: subStart + r.end - 1, usage: r.usage || usage };
    }
    return { list: [], at: cur.s, end: ctx.curEnd, usage };
  }

  const done = args;
  const coordlike = (w) => w && (w[0] === '~' || w[0] === '^' || /^[+-]?(?:\d|\.\d)/.test(w));
  const literals = (words) => {
    const ql = q.toLowerCase();
    return buildResult(words.filter((w) => w.toLowerCase().startsWith(ql) && w !== q), { at: cur.s, end: ctx.curEnd, usage, lastWord: q });
  };
  const results = (cands) => buildResult(cands, { at: cur.s, end: ctx.curEnd, usage, lastWord: q });
  const coordEmit = (startIdx, kind) => {
    if (startIdx < done.length) {
      return coordSuggestRaw(g, kind, before.slice(done[startIdx].s, cursor), done[startIdx].s, cursor, usage);
    }
    return coordSuggestRaw(g, kind, before.slice(cur.s, cursor), cur.s, cursor, usage);
  };
  const objectives = () => (g && g.scoreboard && g.scoreboard.objectives ? Object.keys(g.scoreboard.objectives) : []);
  const bossbars = () => (g && g.bossBars ? Object.keys(g.bossBars) : []);
  const functionIds = () => (typeof DataPacks !== 'undefined' && DataPacks.names ? DataPacks.names() : []);
  const dims = () => ['minecraft:overworld', 'minecraft:the_end', 'minecraft:the_nether'].concat(typeof DataPacks !== 'undefined' && DataPacks.dimensions ? Object.keys(DataPacks.dimensions) : []);
  const entitySug = () => entityArgSuggest(g, ctx, usage);

  const DIMS = { kind: 'dead' };
  let pending = { kind: 'sub' };
  let i = 0;
  while (i < done.length) {
    const tok = done[i], w = tok.w;
    switch (pending.kind) {
      case 'sub': {
        if (EXEC_SUBS.includes(w)) {
          if (w === 'as' || w === 'at') pending = { kind: 'sel' };
          else if (w === 'positioned') pending = { kind: 'positioned' };
          else if (w === 'rotated') pending = { kind: 'rotated' };
          else if (w === 'facing') pending = { kind: 'facing' };
          else if (w === 'align') pending = { kind: 'align' };
          else if (w === 'anchored') pending = { kind: 'anchor' };
          else if (w === 'in') pending = { kind: 'dim' };
          else if (w === 'on') pending = { kind: 'on' };
          else if (w === 'if' || w === 'unless') pending = { kind: 'cond' };
          else if (w === 'store') pending = { kind: 'store' };
          else if (w === 'summon') pending = { kind: 'summon' };
          else if (w === 'run') pending = { kind: 'dead' };
          i++; continue;
        }
        pending = DIMS; i = done.length; break;
      }
      case 'sel': { pending = { kind: 'sub' }; i++; continue; }
      case 'anchor': { pending = { kind: 'sub' }; i++; continue; }
      case 'dim': { pending = { kind: 'sub' }; i++; continue; }
      case 'on': { pending = { kind: 'sub' }; i++; continue; }
      case 'heightmap': { pending = { kind: 'sub' }; i++; continue; }
      case 'align': { pending = { kind: 'sub' }; i++; continue; }
      case 'summon': { pending = { kind: 'sub' }; i++; continue; }
      case 'positioned': {
        if (w === 'as') { pending = { kind: 'sel' }; i++; continue; }
        if (w === 'over') { pending = { kind: 'heightmap' }; i++; continue; }
        if (coordlike(w)) { i++; pending = { kind: 'coords', start: i - 1, count: 1, max: 3, coordKind: 'vec', after: { kind: 'sub' } }; continue; }
        pending = DIMS; i = done.length; break;
      }
      case 'rotated': {
        if (w === 'as') { pending = { kind: 'sel' }; i++; continue; }
        if (coordlike(w)) { pending = { kind: 'rot', count: 1 }; i++; continue; }
        pending = DIMS; i = done.length; break;
      }
      case 'rot': {
        if (coordlike(w) && pending.count < 2) {
          pending.count++; i++;
          if (pending.count >= 2) pending = { kind: 'sub' };
          continue;
        }
        pending = DIMS; i = done.length; break;
      }
      case 'facing': {
        if (w === 'entity') { pending = { kind: 'facingSel' }; i++; continue; }
        if (coordlike(w)) { i++; pending = { kind: 'coords', start: i - 1, count: 1, max: 3, coordKind: 'vec', after: { kind: 'sub' } }; continue; }
        pending = DIMS; i = done.length; break;
      }
      case 'facingSel': { pending = { kind: 'facingAnchor' }; i++; continue; }
      case 'facingAnchor': { pending = { kind: 'sub' }; i++; continue; }
      case 'coords': {
        if (coordlike(w) && pending.count < pending.max) {
          pending.count++; i++;
          if (pending.count >= pending.max) pending = pending.after || { kind: 'sub' };
          continue;
        }
        pending = DIMS; i = done.length; break;
      }
      case 'cond': {
        if (EXEC_IFS.includes(w)) {
          if (w === 'block' || w === 'biome' || w === 'loaded') { i++; pending = { kind: 'coords', start: i, count: 0, max: 3, coordKind: 'pos', after: w === 'loaded' ? { kind: 'sub' } : { kind: 'condArg', cond: w } }; continue; }
          if (w === 'blocks') { i++; pending = { kind: 'blocks', start: i, count: 0 }; continue; }
          if (w === 'entity') { i++; pending = { kind: 'csel' }; continue; }
          if (w === 'predicate') { i++; pending = { kind: 'predicateArg' }; continue; }
          if (w === 'function') { i++; pending = { kind: 'functionArg' }; continue; }
          if (w === 'dimension') { i++; pending = { kind: 'dimensionArg' }; continue; }
          if (w === 'score') { i++; pending = { kind: 'scoreT' }; continue; }
          if (w === 'data') { i++; pending = { kind: 'dataSrc' }; continue; }
          if (w === 'items') { i++; pending = { kind: 'itemsSrc' }; continue; }
          if (w === 'stopwatch') { i++; pending = { kind: 'stopwatchId' }; continue; }
        }
        pending = DIMS; i = done.length; break;
      }
      case 'blocks': {
        if (coordlike(w) && pending.count < 9) {
          pending.count++; i++;
          if (pending.count >= 9) pending = { kind: 'blocksMask' };
          continue;
        }
        pending = DIMS; i = done.length; break;
      }
      case 'blocksMask': { pending = { kind: 'sub' }; i++; continue; }
      case 'condArg': { pending = { kind: 'sub' }; i++; continue; }
      case 'csel': { pending = pending.then || { kind: 'sub' }; i++; continue; }
      case 'free1': { pending = { kind: 'sub' }; i++; continue; }
      case 'free2': { pending = { kind: 'free1' }; i++; continue; }
      case 'predicateArg': { pending = { kind: 'sub' }; i++; continue; }
      case 'functionArg': { pending = { kind: 'sub' }; i++; continue; }
      case 'dimensionArg': { pending = { kind: 'sub' }; i++; continue; }
      case 'scoreT': { pending = { kind: 'scoreObj' }; i++; continue; }
      case 'scoreObj': { pending = { kind: 'scoreOp' }; i++; continue; }
      case 'scoreOp': {
        if (w === 'matches') { pending = { kind: 'scoreRange' }; i++; continue; }
        if (['<', '<=', '=', '>', '>='].includes(w)) { pending = { kind: 'scoreSrc' }; i++; continue; }
        pending = DIMS; i = done.length; break;
      }
      case 'scoreRange': { pending = { kind: 'sub' }; i++; continue; }
      case 'scoreSrc': { pending = { kind: 'scoreSrcObj' }; i++; continue; }
      case 'scoreSrcObj': { pending = { kind: 'sub' }; i++; continue; }
      case 'dataSrc': {
        if (w === 'block') { i++; pending = { kind: 'coords', start: i, count: 0, max: 3, coordKind: 'pos', after: { kind: 'free1' } }; continue; }
        if (w === 'entity') { i++; pending = { kind: 'dataEntitySel' }; continue; }
        if (w === 'storage') { i++; pending = { kind: 'free2' }; continue; }
        pending = DIMS; i = done.length; break;
      }
      case 'dataEntitySel': { pending = { kind: 'free1' }; i++; continue; }
      case 'itemsSrc': {
        if (w === 'block') { i++; pending = { kind: 'coords', start: i, count: 0, max: 3, coordKind: 'pos', after: { kind: 'itemsSlots' } }; continue; }
        if (w === 'entity') { i++; pending = { kind: 'itemsEntitySel' }; continue; }
        pending = DIMS; i = done.length; break;
      }
      case 'itemsEntitySel': { pending = { kind: 'itemsSlots' }; i++; continue; }
      case 'itemsSlots': { pending = { kind: 'itemsPred' }; i++; continue; }
      case 'itemsPred': { pending = { kind: 'sub' }; i++; continue; }
      case 'stopwatchId': { pending = { kind: 'stopwatchRange' }; i++; continue; }
      case 'stopwatchRange': { pending = { kind: 'sub' }; i++; continue; }
      case 'store': {
        if (w === 'result' || w === 'success') { pending = { kind: 'storeAction' }; i++; continue; }
        pending = DIMS; i = done.length; break;
      }
      case 'storeAction': {
        if (w === 'score') { i++; pending = { kind: 'storeScoreT' }; continue; }
        if (w === 'bossbar') { i++; pending = { kind: 'storeBossId' }; continue; }
        if (w === 'block') { i++; pending = { kind: 'coords', start: i, count: 0, max: 3, coordKind: 'pos', after: { kind: 'storePath' } }; continue; }
        if (w === 'entity') { i++; pending = { kind: 'storeEntitySel' }; continue; }
        if (w === 'storage') { i++; pending = { kind: 'storeStorageId' }; continue; }
        pending = DIMS; i = done.length; break;
      }
      case 'storeScoreT': { pending = { kind: 'storeScoreObj' }; i++; continue; }
      case 'storeScoreObj': { pending = { kind: 'sub' }; i++; continue; }
      case 'storeBossId': { pending = { kind: 'storeBossField' }; i++; continue; }
      case 'storeBossField': { pending = { kind: 'sub' }; i++; continue; }
      case 'storeEntitySel': { pending = { kind: 'storePath' }; i++; continue; }
      case 'storeStorageId': { pending = { kind: 'storePath' }; i++; continue; }
      case 'storePath': { pending = { kind: 'storeType' }; i++; continue; }
      case 'storeType': { pending = { kind: 'storeScale' }; i++; continue; }
      case 'storeScale': { pending = { kind: 'sub' }; i++; continue; }
      default: { pending = DIMS; i = done.length; break; }
    }
  }

  // If the cursor is in the middle of the run redirect or token later, stop silently.
  if (args.some((t) => t.w === 'run')) return { list: [], at: cur.s, end: ctx.curEnd, usage };

  switch (pending.kind) {
    case 'sub': return literals(EXEC_SUBS);
    case 'sel': return entitySug();
    case 'anchor': return literals(['eyes', 'feet']);
    case 'dim': return { ...buildResult(dims(), { at: cur.s, end: ctx.curEnd, usage, lastWord: q }), usage };
    case 'on': return literals(EXEC_RELATIONS);
    case 'heightmap': return literals(EXEC_HEIGHTMAPS);
    case 'summon': return { ...buildResult(filterRes(CMD_MOBS(), q), { at: cur.s, end: ctx.curEnd, usage, lastWord: q }), usage };
    case 'align': return { list: [], at: cur.s, end: ctx.curEnd, usage };
    case 'positioned': {
      if (cur.w.startsWith('~') || cur.w.startsWith('^') || /^[+-]?(?:\d|\.\d)/.test(cur.w)) {
        return coordSuggestRaw(g, 'vec', before.slice(cur.s, cursor), cur.s, cursor, usage);
      }
      if (cur.w.includes(' ')) return { list: [], at: cur.s, end: ctx.curEnd, usage };
      const lits = ['as', 'over'].filter((c) => c.toLowerCase().startsWith(q.toLowerCase()) && c !== q);
      const cr = coordSuggestRaw(g, 'vec', before.slice(cur.s, cursor), cur.s, cursor, usage).list;
      return buildResult([...lits, ...cr], { at: cur.s, end: ctx.curEnd, usage, lastWord: q });
    }
    case 'rotated': return literals(['as']);
    case 'rot': return { list: [], at: cur.s, end: ctx.curEnd, usage };
    case 'facing': {
      if (cur.w.startsWith('@') || cur.w.startsWith('~') || cur.w.startsWith('^') || /^[+-]?(?:\d|\.\d)/.test(cur.w)) {
        if (cur.w.startsWith('@')) return entitySug();
        return coordSuggestRaw(g, 'vec', before.slice(cur.s, cursor), cur.s, cursor, usage);
      }
      const lits = ['entity'].filter((c) => c.toLowerCase().startsWith(q.toLowerCase()) && c !== q);
      const cr = coordSuggestRaw(g, 'vec', before.slice(cur.s, cursor), cur.s, cursor, usage).list;
      return buildResult([...lits, ...cr], { at: cur.s, end: ctx.curEnd, usage, lastWord: q });
    }
    case 'facingSel': return entitySug();
    case 'facingAnchor': return literals(['eyes', 'feet']);
    case 'coords': return coordEmit(pending.start, pending.coordKind);
    case 'cond': return literals(EXEC_IFS);
    case 'blocks': return coordEmit(pending.start + Math.floor(pending.count / 3) * 3, 'pos');
    case 'blocksMask': return literals(['all', 'masked']);
    case 'condArg': {
      if (pending.cond === 'block') {
        const tok = before.slice(cur.s, cursor);
        const r = blockStateSuggest(g, tok, cur.s, cursor, ctx.curEnd);
        if (r) return { ...r, usage };
        return { ...buildResult(filterRes(CMD_BLOCKS(), q), { at: cur.s, end: ctx.curEnd, usage, lastWord: q }), usage };
      }
      if (pending.cond === 'biome') return { ...buildResult(filterRes(CMD_BIOME_LIST(), q), { at: cur.s, end: ctx.curEnd, usage, lastWord: q }), usage };
      return { list: [], at: cur.s, end: ctx.curEnd, usage };
    }
    case 'csel': return entitySug();
    case 'free1': case 'free2': return { list: [], at: cur.s, end: ctx.curEnd, usage };
    case 'predicateArg': return { ...buildResult(filterRes(CMD_PREDICATES(), q), { at: cur.s, end: ctx.curEnd, usage, lastWord: q }), usage };
    case 'functionArg': return { ...buildResult(filterRes(functionIds(), q), { at: cur.s, end: ctx.curEnd, usage, lastWord: q }), usage };
    case 'dimensionArg': return { ...buildResult(dims(), { at: cur.s, end: ctx.curEnd, usage, lastWord: q }), usage };
    case 'scoreT': case 'scoreSrc': case 'storeScoreT': {
      const r = entitySug();
      return r;
    }
    case 'scoreObj': case 'scoreSrcObj': case 'storeScoreObj': {
      return { ...buildResult(objectives().filter((c) => c.toLowerCase().startsWith(q.toLowerCase()) && c !== q), { at: cur.s, end: ctx.curEnd, usage, lastWord: q }), usage };
    }
    case 'scoreOp': return literals(['<', '<=', '=', '>', '>=', 'matches']);
    case 'scoreRange': return { list: [], at: cur.s, end: ctx.curEnd, usage };
    case 'dataSrc': return literals(['block', 'entity', 'storage']);
    case 'dataEntitySel': case 'itemsEntitySel': case 'storeEntitySel': return entitySug();
    case 'itemsSrc': return literals(['block', 'entity']);
    case 'itemsSlots': return ctxSubChoice(g, ctx, CMD_SLOT_SOURCES);
    case 'itemsPred': return ctxResOrTag(g, ctx, CMD_ITEMS(), CMD_ITEM_TAGS);
    case 'stopwatchId': return { list: [], at: cur.s, end: ctx.curEnd, usage };
    case 'stopwatchRange': return { list: [], at: cur.s, end: ctx.curEnd, usage };
    case 'store': return literals(['result', 'success']);
    case 'storeAction': return literals(EXEC_STORE_TARGETS);
    case 'storeBossId': return { ...buildResult(bossbars().filter((c) => c.toLowerCase().startsWith(q.toLowerCase()) && c !== q), { at: cur.s, end: ctx.curEnd, usage, lastWord: q }), usage };
    case 'storeBossField': return literals(['max', 'value']);
    case 'storeStorageId': return { list: [], at: cur.s, end: ctx.curEnd, usage };
    case 'storePath': return { list: [], at: cur.s, end: ctx.curEnd, usage };
    case 'storeType': return literals(EXEC_STORE_TYPES);
    case 'storeScale': return { list: [], at: cur.s, end: ctx.curEnd, usage };
    default: return { list: [], at: cur.s, end: ctx.curEnd, usage };
  }
}

// ---- command name + argument resolution -------------------------------------------------------
function resolveChoice(g, ch, argsTexts) {
  if (ch == null) return [];
  if (Array.isArray(ch)) return ch;
  if (typeof ch === 'function') { try { const r = ch(g, argsTexts); return r == null ? [] : r; } catch (e) { return []; } }
  if (typeof ch === 'string') return [ch];
  return ch;
}
function filterChoiceList(choice, q, lastWord) {
  if (choice && choice.coord) return choice;
  if (!choice) return [];
  if (choice.none) return [];
  if (choice.sel) return [];
  if (choice.time) return [];
  if (choice.block) return filterRes(CMD_BLOCKS(), q);
  if (choice.res) {
    let raw = choice.res;
    if (typeof raw === 'function') { try { raw = raw(); } catch (e) { raw = []; } }
    const ids = Array.isArray(raw) ? raw : [];
    return filterRes(ids, q);
  }
  if (Array.isArray(choice)) {
    const ql = String(q).toLowerCase();
    return choice.filter((c) => typeof c === 'string' && c.toLowerCase().startsWith(ql) && c !== q);
  }
  return [];
}

// 26.3 ItemParser: item id then optional [data components]; suggestions follow its parser state
const _compSet = new Set(CMD_COMPONENTS);
function _compPath(s) {
  s = String(s);
  if (s.includes(':')) return s.startsWith('minecraft:') ? s.slice(10) : null;
  return s;
}
function _compExact(s) { const p = _compPath(s); return p != null && _compSet.has(p); }
function _itemExact(s) {
  const p = _compPath(s);
  return p != null && typeof ITEM_KEY !== 'undefined' && Object.prototype.hasOwnProperty.call(ITEM_KEY, p);
}
function itemArgSuggest(g, ctx, usage) {
  const tok = ctx.before.slice(ctx.cur.s, ctx.cursor);
  const curEnd = ctx.curEnd;
  const mk = (cands, at, end) => buildResult(cands, { at: at == null ? ctx.cur.s : at, end: end == null ? curEnd : end, usage, lastWord: '' });
  const open = tok.indexOf('[');
  if (open < 0) {
    if (!tok) return mk(filterRes(CMD_ITEMS(), ''));
    if (_itemExact(tok)) return mk(['['], ctx.cursor, ctx.cursor);
    return mk(filterRes(CMD_ITEMS(), tok));
  }
  const itemPart = tok.slice(0, open);
  if (!_itemExact(itemPart)) return mk([]);
  let rest = tok.slice(open + 1);
  // find the closing bracket outside quotes
  let closed = false, q = null;
  for (let i = 0; i < rest.length; i++) {
    const ch = rest[i];
    if (q) { if (ch === q) q = null; }
    else if (ch === '"' || ch === "'") q = ch;
    else if (ch === ']') { closed = true; break; }
  }
  if (closed) return mk([]);
  // split top-level commas to find visited components and current segment
  const segs = []; let segStart = 0, depth = 0; q = null;
  for (let i = 0; i < rest.length; i++) {
    const ch = rest[i];
    if (q) { if (ch === q) q = null; }
    else if (ch === '"' || ch === "'") q = ch;
    else if (ch === '[' || ch === '{') depth++;
    else if (ch === ']' || ch === '}') depth = Math.max(0, depth - 1);
    else if (ch === ',' && depth === 0) { segs.push(rest.slice(segStart, i)); segStart = i + 1; }
  }
  const curSeg = rest.slice(segStart);
  const visited = new Set();
  for (const sg of segs) {
    let nm = sg.trim();
    if (nm.startsWith('!')) nm = nm.slice(1);
    const eq = nm.indexOf('=');
    if (eq >= 0) nm = nm.slice(0, eq);
    nm = nm.trim();
    if (_compExact(nm)) visited.add(_compPath(nm));
  }
  const compCands = (prefix, suffix) => filterRes(CMD_COMPONENTS.filter((c) => !visited.has(c)), prefix).map((id) => id + suffix);
  const curAbsStart = ctx.cur.s + open + 1 + segStart;
  if (!curSeg) {
    // at component start (right after '[' or after ',')
    const ids = compCands('', '=');
    return mk(['!', ...ids], ctx.cursor, ctx.cursor);
  }
  if (curSeg.startsWith('!')) {
    const name = curSeg.slice(1);
    const nameStart = ctx.cursor - name.length;
    if (_compExact(name)) {
      return mk([',', ']'], ctx.cursor, ctx.cursor);
    }
    return mk(filterRes(CMD_COMPONENTS.filter((c) => !visited.has(c)), name), nameStart, ctx.cursor);
  }
  const eq = curSeg.indexOf('=');
  if (eq < 0) {
    const name = curSeg;
    const nameStart = ctx.cursor - name.length;
    if (_compExact(name)) {
      if (visited.has(_compPath(name))) return mk(['!', ...compCands('', '=')], ctx.cursor, ctx.cursor);
      return mk(['='], ctx.cursor, ctx.cursor);
    }
    // suggestComponentAssignmentOrRemoval always offers '!' plus matching components with '='
    return mk(['!', ...compCands(name, '=')], nameStart, ctx.cursor);
  }
  const name = curSeg.slice(0, eq), val = curSeg.slice(eq + 1);
  if (!_compExact(name)) return mk([]);
  if (!val) return mk([]);
  // component value consumed; then NextOrEnd suggests ',' and ']' at the cursor
  return mk([',', ']'], ctx.cursor, ctx.cursor);
}

// suggestions for a chat input up to cursorPos: { list, at, end, usage }; null if not a command prefix
function cmdSuggest(g, text, depth, cursorPos) {
  depth = typeof depth === 'number' ? depth : 0;
  if (typeof text !== 'string' || !text.startsWith('/')) return null;
  if (text[1] === ' ') return null; // a message, not a command
  let cursor = typeof cursorPos === 'number' ? cursorPos : text.length;
  cursor = Math.max(1, Math.min(text.length, cursor));
  const before = text.slice(0, cursor);
  const entries = cmdEntries(g), cmds = entries.cmds, byName = entries.byName;
  // tokenise before cursor
  let cmdStart = 1;
  while (cmdStart < before.length && before[cmdStart] === ' ') cmdStart++;
  const toks = [];
  let i = cmdStart;
  while (i < before.length) {
    while (i < before.length && before[i] === ' ') i++;
    if (i >= before.length) break;
    const s = i; let q = null;
    while (i < before.length) { const ch = before[i]; if (q) { if (ch === q) q = null; } else if (ch === '"' || ch === "'") q = ch; else if (ch === ' ') break; i++; }
    toks.push({ w: before.slice(s, i), s, e: i });
  }
  const endsSpace = before.length > cmdStart && before[before.length - 1] === ' ';
  let cur, argsDone;
  if (endsSpace) {
    cur = { w: '', s: cursor, e: cursor, q: '' };
    argsDone = toks.slice();
  } else if (!toks.length) {
    cur = { w: '', s: cmdStart, e: cmdStart, q: '' };
    argsDone = [];
  } else {
    const last = toks[toks.length - 1];
    cur = { w: last.w, s: last.s, e: last.e, q: before.slice(last.s, cursor) };
    argsDone = toks.slice(0, -1);
  }
  const curEnd = endsSpace ? cursor : tokenEndAt(text, cursor);
  // command-name completion
  if (!argsDone.length && (!endsSpace)) {
    const q = cur.q || '';
    const cands = entries.names.filter((n) => n.toLowerCase().startsWith(q.toLowerCase()) && n !== q);
    const exact = byName.get(q);
    return buildResult(cands, { at: cur.s, end: curEnd, usage: exact ? exact[1] : null, lastWord: q });
  }
  if (!argsDone.length && endsSpace) {
    return buildResult(entries.names.slice(), { at: cur.s, end: cur.s, usage: null, lastWord: '' });
  }
  const cmdNameRaw = argsDone[0].w.replace(/^minecraft:/, '');
  const spec = byName.get(cmdNameRaw);
  if (!spec) return null;
  const args = argsDone.slice(1);
  const argTexts = args.map((t) => t.w);
  const argIndex = args.length;
  const ctx = {
    g, spec, args, argsDone: args, argTexts, argIndex, before, cursor, text, toks, cur, endsSpace, curEnd,
    usage: spec[1], depth,
  };
  // special whole-command suggesters
  if (spec[0] === 'execute' && depth === 0) return executeSuggest(g, ctx, depth);
  if (spec[0] === 'time') {
    const r = timeSuggest(g, ctx);
    if (r) return { ...r, usage: spec[1] };
  }
  if (spec[0] === 'teleport') {
    const r = teleportSuggest(g, ctx, depth);
    if (r) return { ...r, usage: spec[1] };
  }
  if (typeof spec[4] === 'function') {
    ctx.usage = spec[1];
    const r = spec[4](g, ctx);
    if (r) return { ...r, usage: spec[1] };
  }
  // work out argument descriptor/choices
  const specArgs = spec[3] || [];
  let rawChoice = specArgs[argIndex];
  if (rawChoice && rawChoice.coord) {
    // coordinate group: find the first token of this descriptor object
    let groupStart = argIndex;
    while (groupStart > 0 && specArgs[groupStart - 1] === rawChoice) groupStart--;
    const firstTok = groupStart < args.length ? args[groupStart] : null;
    const seqStart = firstTok ? firstTok.s : cur.s;
    const currentInput = before.slice(seqStart, cursor);
    return coordSuggestRaw(g, rawChoice.coord, currentInput, seqStart, cursor, spec[1]);
  }
  let choice = resolveChoice(g, rawChoice, argTexts);
  // 26.3 item argument with data-component syntax
  if ((rawChoice && rawChoice.item) || (choice && choice.item)) {
    return { ...itemArgSuggest(g, ctx, spec[1]), usage: spec[1] };
  }
  // selector argument (whole token)
  if (choice && choice.sel) {
    const tok = cur.w;
    if (tok.startsWith('@') && tok.includes('[')) {
      const r = selectorSuggestToken(g, before.slice(cur.s, cursor), cur.s, cursor, curEnd);
      if (r) return { ...r, usage: spec[1] };
    } else if (tok.startsWith('@') && CMD_SEL.includes(tok)) {
      return { ...buildResult(['['], { at: cursor, end: cursor, lastWord: '' }), usage: spec[1] };
    } else if (tok.startsWith('@')) {
      return { ...selectorBaseSuggest(g, cur.q, cur.s, curEnd, cur.q), usage: spec[1] };
    } else {
      const names = [...CMD_SEL];
      if (g && g.net) for (const p of g.net.players.values()) if (p) names.push(p.name || p);
      const ql = cur.q.toLowerCase();
      return buildResult(names.filter((n) => n.toLowerCase().startsWith(ql) && n !== cur.q), { at: cur.s, end: curEnd, usage: spec[1], lastWord: cur.q });
    }
  }
  // block state argument (also allow block state syntax when user typed '[' anywhere in a block arg)
  if ((choice && choice.block) || (rawChoice && rawChoice.block) || (argIndex >= 0 && specArgs[argIndex] && specArgs[argIndex].block)) {
    const r = blockStateSuggest(g, before.slice(cur.s, cursor), cur.s, cursor, curEnd);
    if (r) return { ...r, usage: spec[1] };
    const ids = filterRes(CMD_BLOCKS(), cur.q);
    return buildResult(ids, { at: cur.s, end: curEnd, usage: spec[1], lastWord: cur.q });
  }
  // time argument descriptor
  if (choice && choice.time) {
    const r = timeSuggestToken(g, before.slice(cur.s, cursor), cur.s, cursor, spec[1]);
    return r || { list: [], at: cur.s, end: curEnd, usage: spec[1] };
  }
  // resource list
  if (choice && choice.res) {
    let raw = choice.res;
    if (typeof raw === 'function') { try { raw = raw(); } catch (e) { raw = []; } }
    const ids = Array.isArray(raw) ? raw : [];
    return buildResult(filterRes(ids, cur.q), { at: cur.s, end: curEnd, usage: spec[1], lastWord: cur.q });
  }
  // None / no argument descriptor
  if (choice && choice.none) return { list: [], at: cur.s, end: curEnd, usage: spec[1] };
  // plain literal list
  if (Array.isArray(choice)) {
    const ql = cur.q.toLowerCase();
    const cands = choice.filter((c) => typeof c === 'string' && c.toLowerCase().startsWith(ql) && c !== cur.q);
    return buildResult(cands, { at: cur.s, end: curEnd, usage: spec[1], lastWord: cur.q });
  }
  return { list: [], at: cur.s, end: curEnd, usage: spec[1] };
}

// ResourceOrTag suggestions: ids plus #tag (26.3 SharedSuggestionProvider.suggestResource)
function ctxResOrTag(g, ctx, ids, tags) {
  const q = ctx.cur.q || '', ql = q.toLowerCase();
  const cands = [];
  for (const id of ids) {
    const full = resId(id);
    if (resMatches(q, full) && full !== q) cands.push(full);
  }
  if (q === '' || ql.startsWith('#')) {
    const pat = ql.startsWith('#') ? ql.slice(1) : ql;
    for (const t of tags) {
      const full = resId(t);
      if (resMatches(pat, full)) {
        const s = '#' + full;
        if (s !== q) cands.push(s);
      }
    }
  }
  return buildResult(cands, { at: ctx.cur.s, end: ctx.curEnd, usage: ctx.usage, lastWord: q });
}
function locateSuggest(g, ctx) {
  const a = ctx.argsDone.map((t) => t.w), idx = ctx.argIndex;
  if (idx === 0) return ctxChoice(g, ctx, ['biome', 'poi', 'structure']);
  if (idx === 1) {
    if (a[0] === 'structure') return ctxResOrTag(g, ctx, CMD_STRUCTURE_LIST(), CMD_STRUCTURE_TAGS);
    if (a[0] === 'biome') return ctxResOrTag(g, ctx, CMD_BIOME_LIST(), CMD_BIOME_TAGS);
    if (a[0] === 'poi') return ctxResOrTag(g, ctx, CMD_POI_TYPES, CMD_POI_TAGS);
  }
  return _ctxEmpty(ctx);
}
function fillbiomeSuggest(g, ctx) {
  const a = ctx.argsDone.map((t) => t.w), idx = ctx.argIndex;
  if (idx >= 0 && idx <= 2) return coordResult(g, 'pos', ctx, 0);
  if (idx >= 3 && idx <= 5) return coordResult(g, 'pos', ctx, 3);
  if (idx === 6) return ctxRes(g, ctx, CMD_BIOME_LIST());
  if (idx === 7) return ctxChoice(g, ctx, ['replace']);
  if (idx === 8) return ctxResOrTag(g, ctx, CMD_BIOME_LIST(), CMD_BIOME_TAGS);
  return _ctxEmpty(ctx);
}

// /data <block|entity|storage> ... (26.3 provider-first tree)
function dataSuggest(g, ctx) {
  const a = ctx.argsDone.map((t) => t.w), idx = ctx.argIndex, usage = ctx.usage;
  const choice = (list) => ctxChoice(g, ctx, list);
  const storageIds = () => (g && g.storage ? Object.keys(g.storage).map((k) => (k.includes(':') ? k : 'minecraft:' + k)) : []);
  const providers = ['block', 'entity', 'storage'];
  if (idx === 0) return choice(providers);
  const src = a[0];
  let p;
  if (src === 'block') {
    if (idx >= 1 && idx <= 3) return coordResult(g, 'pos', ctx, 1);
    p = 4;
  } else if (src === 'entity') {
    if (idx === 1) return entityArgSuggest(g, ctx, usage);
    p = 2;
  } else if (src === 'storage') {
    if (idx === 1) return ctxRes(g, ctx, storageIds());
    p = 2;
  } else return _ctxEmpty(ctx);
  if (idx === p) return choice(['get', 'merge', 'modify', 'remove']);
  const sub = a[p];
  if (sub === 'modify') {
    if (idx === p + 1) return _ctxEmpty(ctx); // targetPath
    if (idx === p + 2) return choice(['append', 'compute', 'insert', 'merge', 'prepend', 'set', 'value']);
    const op = a[p + 2];
    if (op === 'compute') {
      if (idx === p + 3) return choice(['block', 'default', 'entity']);
      const cs = a[p + 3];
      if (cs === 'default') {
        if (idx === p + 4) return choice(['float', 'integer']);
        if (idx === p + 5) return ctxRes(g, ctx, a[p + 4] === 'float' ? CMD_FLOAT_PROVIDERS() : CMD_INT_PROVIDERS());
      } else if (cs === 'block') {
        if (idx >= p + 4 && idx <= p + 6) return coordResult(g, 'pos', ctx, p + 4);
        if (idx === p + 7) return choice(['float', 'integer']);
        if (idx === p + 8) return ctxRes(g, ctx, a[p + 7] === 'float' ? CMD_FLOAT_PROVIDERS() : CMD_INT_PROVIDERS());
      } else if (cs === 'entity') {
        if (idx === p + 4) return entityArgSuggest(g, ctx, usage);
        if (idx === p + 5) return choice(['float', 'integer']);
        if (idx === p + 6) return ctxRes(g, ctx, a[p + 5] === 'float' ? CMD_FLOAT_PROVIDERS() : CMD_INT_PROVIDERS());
      }
      return _ctxEmpty(ctx);
    }
    if (op === 'value') return _ctxEmpty(ctx);
    if (['append', 'insert', 'merge', 'prepend', 'set'].includes(op)) {
      let qidx;
      if (op === 'insert') {
        if (idx === p + 3) return _ctxEmpty(ctx); // index
        qidx = p + 4;
      } else qidx = p + 3;
      if (idx === qidx) return choice(['from', 'string']);
      const mode = a[qidx];
      if (mode !== 'from' && mode !== 'string') return _ctxEmpty(ctx);
      if (idx === qidx + 1) return choice(providers);
      const ssrc = a[qidx + 1], base = qidx + 2;
      if (ssrc === 'block') {
        if (idx >= base && idx <= base + 2) return coordResult(g, 'pos', ctx, base);
      } else if (ssrc === 'entity') {
        if (idx === base) return entityArgSuggest(g, ctx, usage);
      } else if (ssrc === 'storage') {
        if (idx === base) return ctxRes(g, ctx, storageIds());
      }
      return _ctxEmpty(ctx);
    }
    return _ctxEmpty(ctx);
  }
  return _ctxEmpty(ctx); // merge nbt / get [path [scale]] / remove path: no static suggestions
}

// ---- 26.3 command tree aligned suggesters ------------------------------------------------------
function _ctxEmpty(ctx) { return { list: [], at: ctx.cur.s, end: ctx.curEnd, usage: ctx.usage }; }
function ctxChoice(g, ctx, list) {
  const q = ctx.cur.q || '', ql = q.toLowerCase();
  const cands = (list || []).filter((c) => typeof c === 'string' && c.toLowerCase().startsWith(ql) && c !== q);
  return buildResult(cands, { at: ctx.cur.s, end: ctx.curEnd, usage: ctx.usage, lastWord: q });
}
function ctxSubChoice(g, ctx, list) {
  const q = ctx.cur.q || '', ql = q.toLowerCase();
  const cands = (list || []).filter((c) => typeof c === 'string' && resSubMatch(ql, c.toLowerCase()) && c !== q);
  return buildResult(cands, { at: ctx.cur.s, end: ctx.curEnd, usage: ctx.usage, lastWord: q });
}
function ctxRes(g, ctx, ids) {
  const q = ctx.cur.q || '';
  const list = filterRes(ids, q).filter((id) => id !== q);
  return buildResult(list, { at: ctx.cur.s, end: ctx.curEnd, usage: ctx.usage, lastWord: q });
}
function coordWithLiterals(g, ctx, kind, groupStart, literals) {
  const cr = coordResult(g, kind, ctx, groupStart);
  if (groupStart === ctx.argsDone.length) {
    const q = ctx.cur.q || '', ql = q.toLowerCase();
    const extra = (literals || []).filter((w) => w.toLowerCase().startsWith(ql) && w !== q);
    if (extra.length) return buildResult(cr.list.concat(extra), { at: ctx.cur.s, end: ctx.curEnd, usage: ctx.usage, lastWord: q });
  }
  return cr;
}
function _packSuggestionName(name) {
  name = String(name);
  if (/^[A-Za-z0-9_.-]+$/.test(name)) return name;
  return '"' + name.replace(/\\/g, '\\\\').replace(/"/g, '\\"') + '"';
}
function _dataPackNames(g, enabled) {
  const packs = (typeof DataPacks !== 'undefined' && DataPacks && Array.isArray(DataPacks.packs)) ? DataPacks.packs : [];
  if (enabled) return ['vanilla', ...packs.filter((p) => p && p.on !== false).map((p) => p.name)].map(_packSuggestionName);
  return packs.filter((p) => p && p.on === false).map((p) => p.name).map(_packSuggestionName);
}

// /item 26.3: replace|fill|override|modify <block|entity> <target> <slots> (from <block|entity> ... <sourceSlots> [modifier] | with <item> [count])
// or modify <target> <slots> <modifier>
function itemCmdSuggest(g, ctx) {
  const a = ctx.argsDone.map((t) => t.w), idx = ctx.argIndex, usage = ctx.usage;
  if (idx === 0) return ctxChoice(g, ctx, ['fill', 'modify', 'override', 'replace']);
  if (idx === 1) return ctxChoice(g, ctx, ['block', 'entity']);
  const action = a[0], prov = a[1];
  let slotIdx;
  if (prov === 'block') {
    if (idx >= 2 && idx <= 4) return coordResult(g, 'pos', ctx, 2);
    slotIdx = 5;
  } else if (prov === 'entity') {
    if (idx === 2) return entityArgSuggest(g, ctx, usage);
    slotIdx = 3;
  } else return _ctxEmpty(ctx);
  if (idx === slotIdx) return ctxSubChoice(g, ctx, CMD_SLOT_SOURCES);
  if (idx < slotIdx) return _ctxEmpty(ctx);
  const isModify = action === 'modify';
  if (idx === slotIdx + 1) return isModify ? _ctxEmpty(ctx) : ctxChoice(g, ctx, ['from', 'with']);
  if (isModify) return _ctxEmpty(ctx);
  const mode = a[slotIdx + 1];
  if (mode === 'with') {
    if (idx === slotIdx + 2) return itemArgSuggest(g, ctx, usage);
    return _ctxEmpty(ctx);
  }
  if (mode === 'from') {
    if (idx === slotIdx + 2) return ctxChoice(g, ctx, ['block', 'entity']);
    const srcProv = a[slotIdx + 2];
    if (srcProv === 'block') {
      const s0 = slotIdx + 3;
      if (idx >= s0 && idx <= s0 + 2) return coordResult(g, 'pos', ctx, s0);
      const srcSlotIdx = s0 + 3;
      if (idx === srcSlotIdx) return ctxSubChoice(g, ctx, CMD_SLOT_SOURCES);
      return _ctxEmpty(ctx);
    }
    if (srcProv === 'entity') {
      const selIdx = slotIdx + 3;
      if (idx === selIdx) return entityArgSuggest(g, ctx, usage);
      const srcSlotIdx = slotIdx + 4;
      if (idx === srcSlotIdx) return ctxSubChoice(g, ctx, CMD_SLOT_SOURCES);
      return _ctxEmpty(ctx);
    }
  }
  return _ctxEmpty(ctx);
}

// /swing [targets] [mainhand|offhand] [animation] [duration]
function swingSuggest(g, ctx) {
  const a = ctx.argsDone.map((t) => t.w), idx = ctx.argIndex;
  if (idx === 0) return entityArgSuggest(g, ctx, ctx.usage);
  if (idx === 1) return ctxChoice(g, ctx, ['mainhand', 'offhand']);
  if (idx === 2) return ctxChoice(g, ctx, ['none', 'stab', 'whack']);
  if (idx === 3) return timeResult(g, ctx, 3) || _ctxEmpty(ctx);
  return _ctxEmpty(ctx);
}

// /rotate <target> <facing <location>|facing entity <entity> [eyes|feet]|rotation>
function rotateSuggest(g, ctx) {
  const a = ctx.argsDone.map((t) => t.w), idx = ctx.argIndex;
  if (idx === 0) return entityArgSuggest(g, ctx, ctx.usage);
  if (idx === 1) return ctxChoice(g, ctx, ['facing']);
  if (a[1] !== 'facing') return _ctxEmpty(ctx);
  if (idx === 2) return coordWithLiterals(g, ctx, 'vec', 2, ['entity']);
  if (a[2] === 'entity') {
    if (idx === 3) return entityArgSuggest(g, ctx, ctx.usage);
    if (idx === 4) return ctxChoice(g, ctx, ['eyes', 'feet']);
    return _ctxEmpty(ctx);
  }
  if (idx >= 3 && idx <= 4) return coordResult(g, 'vec', ctx, 2);
  return _ctxEmpty(ctx);
}

// /tick freeze|unfreeze|query|rate|sprint|step
function tickSuggest(g, ctx) {
  const a = ctx.argsDone.map((t) => t.w), idx = ctx.argIndex;
  if (idx === 0) return ctxChoice(g, ctx, ['freeze', 'query', 'rate', 'sprint', 'step', 'unfreeze']);
  if (idx === 1) {
    if (a[0] === 'rate') return ctxChoice(g, ctx, ['20']);
    if (a[0] === 'step') return ctxChoice(g, ctx, ['1s', '1t', 'stop']);
    if (a[0] === 'sprint') return ctxChoice(g, ctx, ['1d', '3d', '60s', 'stop']);
  }
  return _ctxEmpty(ctx);
}

// /random reset <*|sequence> <seed> <includeWorldSeed> <includeSequenceId>; roll|value <range> [sequence]
function randomSuggest(g, ctx) {
  const a = ctx.argsDone.map((t) => t.w), idx = ctx.argIndex;
  if (idx === 0) return ctxChoice(g, ctx, ['reset', 'roll', 'value']);
  if (a[0] === 'reset') {
    if (idx === 1) return ctxChoice(g, ctx, ['*']);
    if (idx === 2) return _ctxEmpty(ctx);
    if (idx === 3 || idx === 4) return ctxChoice(g, ctx, ['false', 'true']);
    return _ctxEmpty(ctx);
  }
  return _ctxEmpty(ctx);
}

// /datapack create|disable|enable|list
function datapackSuggest(g, ctx) {
  const a = ctx.argsDone.map((t) => t.w), idx = ctx.argIndex;
  if (idx === 0) return ctxChoice(g, ctx, ['create', 'disable', 'enable', 'list']);
  if (a[0] === 'enable') {
    if (idx === 1) return ctxSubChoice(g, ctx, _dataPackNames(g, false));
    if (idx === 2) return ctxChoice(g, ctx, ['after', 'before', 'first', 'last']);
    if (idx === 3 && (a[2] === 'after' || a[2] === 'before')) return ctxSubChoice(g, ctx, _dataPackNames(g, true));
    return _ctxEmpty(ctx);
  }
  if (a[0] === 'disable') {
    if (idx === 1) return ctxSubChoice(g, ctx, _dataPackNames(g, true));
    return _ctxEmpty(ctx);
  }
  if (a[0] === 'list') {
    if (idx === 1) return ctxChoice(g, ctx, ['available', 'enabled']);
    return _ctxEmpty(ctx);
  }
  return _ctxEmpty(ctx);
}

// /gamerule <rule> [value]: canonical snake_case literal + minecraft:<id> sibling
function gameruleSuggest(g, ctx) {
  const a = ctx.argsDone.map((t) => t.w), idx = ctx.argIndex;
  if (idx === 0) {
    const all = [];
    for (const r of Object.keys(CMD_GAMERULE_TYPES)) { all.push(r); all.push('minecraft:' + r); }
    return ctxChoice(g, ctx, all);
  }
  if (idx === 1) {
    const rule = String(a[0] || '').replace(/^minecraft:/, '');
    if (CMD_GAMERULE_TYPES[rule] === true) return ctxChoice(g, ctx, ['false', 'true']);
  }
  return _ctxEmpty(ctx);
}

// /recipe give|take <players> <*|recipe id>
function recipeSuggest(g, ctx) {
  const idx = ctx.argIndex;
  if (idx === 0) return ctxChoice(g, ctx, ['give', 'take']);
  if (idx === 1) return entityArgSuggest(g, ctx, ctx.usage);
  if (idx === 2) {
    const q = ctx.cur.q || '';
    const cands = [];
    if ('*'.startsWith(q.toLowerCase()) && '*' !== q) cands.push('*');
    for (const id of filterRes(CMD_RECIPES_IDS, q)) if (id !== q) cands.push(id);
    return buildResult(cands, { at: ctx.cur.s, end: ctx.curEnd, usage: ctx.usage, lastWord: q });
  }
  return _ctxEmpty(ctx);
}

// /stopwatch create|query|remove|restart
function stopwatchSuggest(g, ctx) {
  const idx = ctx.argIndex;
  if (idx === 0) return ctxChoice(g, ctx, ['create', 'query', 'remove', 'restart']);
  return _ctxEmpty(ctx); // no stopwatches exist by default; ids have no static suggestions
}

// /dialog show <targets> <dialog> | clear <targets>
function dialogSuggest(g, ctx) {
  const a = ctx.argsDone.map((t) => t.w), idx = ctx.argIndex;
  if (idx === 0) return ctxChoice(g, ctx, ['clear', 'show']);
  if (a[0] === 'show') {
    if (idx === 1) return entityArgSuggest(g, ctx, ctx.usage);
    if (idx === 2) return ctxRes(g, ctx, CMD_DIALOGS());
    return _ctxEmpty(ctx);
  }
  if (a[0] === 'clear') {
    if (idx === 1) return entityArgSuggest(g, ctx, ctx.usage);
  }
  return _ctxEmpty(ctx);
}

// /posteffect add|clear|list|remove
function posteffectSuggest(g, ctx) {
  const a = ctx.argsDone.map((t) => t.w), idx = ctx.argIndex;
  if (idx === 0) return ctxChoice(g, ctx, ['add', 'clear', 'list', 'remove']);
  if (idx === 1) return entityArgSuggest(g, ctx, ctx.usage);
  if (idx === 2 && (a[0] === 'add' || a[0] === 'remove')) return ctxRes(g, ctx, CMD_POST_EFFECTS);
  return _ctxEmpty(ctx);
}

// /fetchprofile name|id|entity
function fetchprofileSuggest(g, ctx) {
  const a = ctx.argsDone.map((t) => t.w), idx = ctx.argIndex;
  if (idx === 0) return ctxChoice(g, ctx, ['entity', 'id', 'name']);
  if (idx === 1 && a[0] === 'entity') return entityArgSuggest(g, ctx, ctx.usage);
  return _ctxEmpty(ctx);
}

// /test 26.4.1 GameTest 子命令
function testSuggest(g, ctx) {
  const a = ctx.argsDone.map((t) => t.w), idx = ctx.argIndex;
  const subs = ['clearall', 'clearthat', 'clearthese', 'create', 'locate', 'pos', 'resetclosest', 'resetthese', 'resetthat', 'run', 'runclosest', 'runfailed', 'runmultiple', 'runthat', 'runthese', 'stop', 'verify'];
  const ids = (typeof window !== 'undefined' && typeof window.EXE_TEST_IDS === 'function') ? window.EXE_TEST_IDS() : [];
  if (idx === 0) return ctxChoice(g, ctx, subs);
  const s = a[0];
  if ((s === 'run' || s === 'verify' || s === 'locate' || s === 'runmultiple') && idx === 1) return ctxRes(g, ctx, ['all', ...ids]);
  if (s === 'create' && idx === 1) return ctxRes(g, ctx, ids);
  if (s === 'runfailed' && idx === 1) return ctxChoice(g, ctx, ['true', 'false']);
  if (s === 'clearall' && idx === 1) return ctxChoice(g, ctx, ['10', '50', '250', '1024']);
  return _ctxEmpty(ctx);
}

// /waypoint list | modify <waypoint> <color ...|style ...>
const CMD_TEAM_COLORS = ['aqua', 'black', 'blue', 'dark_aqua', 'dark_blue', 'dark_gray', 'dark_green', 'dark_purple', 'dark_red', 'gold', 'gray', 'green', 'light_purple', 'red', 'white', 'yellow'];
function waypointSuggest(g, ctx) {
  const a = ctx.argsDone.map((t) => t.w), idx = ctx.argIndex;
  if (idx === 0) return ctxChoice(g, ctx, ['list', 'modify']);
  if (a[0] !== 'modify') return _ctxEmpty(ctx);
  if (idx === 1) return entityArgSuggest(g, ctx, ctx.usage);
  if (idx === 2) return ctxChoice(g, ctx, ['color', 'style']);
  if (idx === 3) {
    if (a[2] === 'color') return ctxChoice(g, ctx, [...CMD_TEAM_COLORS, 'hex', 'reset']);
    if (a[2] === 'style') return ctxChoice(g, ctx, ['reset', 'set']);
  }
  return _ctxEmpty(ctx);
}

// /compute <default|block|entity> <float|integer> ...
function computeSuggest(g, ctx) {
  const a = ctx.argsDone.map((t) => t.w), idx = ctx.argIndex;
  if (idx === 0) return ctxChoice(g, ctx, ['default', 'block', 'entity']);
  let base;
  if (a[0] === 'default') base = 1;
  else if (a[0] === 'block') {
    if (idx >= 1 && idx <= 3) return coordResult(g, 'pos', ctx, 1);
    base = 4;
  } else if (a[0] === 'entity') {
    if (idx === 1) return entityArgSuggest(g, ctx, ctx.usage);
    base = 2;
  } else return _ctxEmpty(ctx);
  if (idx === base) return ctxChoice(g, ctx, ['float', 'integer']);
  if (idx === base + 1) {
    if (a[base] === 'float') return ctxRes(g, ctx, CMD_FLOAT_PROVIDERS());
    if (a[base] === 'integer') return ctxRes(g, ctx, CMD_INT_PROVIDERS());
  }
  return _ctxEmpty(ctx);
}

// /return fail | run <command...>
function _runRedirectSuggester(g, ctx, depth) {
  const before = ctx.before, cursor = ctx.cursor, cur = ctx.cur, usage = ctx.usage;
  const toks = ctx.toks || [];
  let runIdx = -1;
  for (let k = 1; k < toks.length; k++) if (toks[k].w === 'run') { runIdx = k; break; }
  if (runIdx < 0) return null;
  const runEnd = toks[runIdx].e;
  let subStart = runEnd;
  while (subStart < cursor && before[subStart] === ' ') subStart++;
  const rest = before.slice(subStart);
  if (!rest) {
    if (depth < 6) {
      const r = cmdSuggest(g, '/', depth + 1, 1);
      if (r) return { list: r.list, at: subStart, end: subStart, usage: r.usage || usage };
    }
    return { list: [], at: subStart, end: subStart, usage };
  }
  if (depth < 6) {
    const subText = '/' + rest;
    const r = cmdSuggest(g, subText, depth + 1, subText.length);
    if (r) return { list: r.list, at: subStart + r.at - 1, end: subStart + r.end - 1, usage: r.usage || usage };
  }
  return { list: [], at: cur.s, end: ctx.curEnd, usage };
}
function returnSuggest(g, ctx) {
  const a = ctx.argsDone.map((t) => t.w), idx = ctx.argIndex;
  if (idx === 0) return ctxChoice(g, ctx, ['fail', 'run']);
  if (a[0] === 'run') {
    const r = _runRedirectSuggester(g, ctx, ctx.depth || 0);
    if (r) return r;
  }
  return _ctxEmpty(ctx);
}

// /function <name> [arguments] | with <block|entity|storage> ...
function functionSuggest(g, ctx) {
  const a = ctx.argsDone.map((t) => t.w), idx = ctx.argIndex;
  if (idx === 0) {
    const names = (typeof DataPacks !== 'undefined' && DataPacks && DataPacks.names) ? DataPacks.names() : [];
    return ctxRes(g, ctx, names);
  }
  if (idx === 1) return ctxChoice(g, ctx, ['with']);
  if (a[1] !== 'with') return _ctxEmpty(ctx);
  if (idx === 2) return ctxChoice(g, ctx, ['block', 'entity', 'storage']);
  const prov = a[2];
  if (prov === 'block') {
    if (idx >= 3 && idx <= 5) return coordResult(g, 'pos', ctx, 3);
    return _ctxEmpty(ctx);
  }
  if (prov === 'entity') {
    if (idx === 3) return entityArgSuggest(g, ctx, ctx.usage);
    return _ctxEmpty(ctx);
  }
  if (prov === 'storage') {
    if (idx === 3) {
      const ids = (g && g.storage) ? Object.keys(g.storage).map((k) => k.includes(':') ? k : 'minecraft:' + k) : [];
      return ctxRes(g, ctx, ids);
    }
    return _ctxEmpty(ctx);
  }
  return _ctxEmpty(ctx);
}

// /clone 26.3
function _clonePredicateSuggest(g, ctx) {
  const tok = ctx.before.slice(ctx.cur.s, ctx.cursor);
  const r = blockStateSuggest(g, tok, ctx.cur.s, ctx.cursor, ctx.curEnd);
  if (r) return { ...r, usage: ctx.usage };
  return ctxRes(g, ctx, CMD_BLOCKS());
}
function cloneSuggest(g, ctx) {
  const a = ctx.argsDone.map((t) => t.w), idx = ctx.argIndex, usage = ctx.usage;
  if (idx === 0) return coordWithLiterals(g, ctx, 'pos', 0, ['from']);
  let base = 0;
  if (a[0] === 'from') {
    if (idx === 1) return ctxRes(g, ctx, CMD_ALL_DIMS());
    base = 2;
  }
  if (idx >= base && idx <= base + 2) return coordResult(g, 'pos', ctx, base);       // begin
  if (idx >= base + 3 && idx <= base + 5) return coordResult(g, 'pos', ctx, base + 3); // end
  const toIdx = base + 6;
  let destStart;
  if (a[toIdx] === 'to') {
    if (idx === toIdx + 1) return ctxRes(g, ctx, CMD_ALL_DIMS());
    destStart = toIdx + 2;
    if (idx >= destStart && idx <= destStart + 2) return coordResult(g, 'pos', ctx, destStart);
  } else {
    if (idx === toIdx) return coordWithLiterals(g, ctx, 'pos', toIdx, ['to']);
    destStart = toIdx;
    if (idx >= destStart + 1 && idx <= destStart + 2) return coordResult(g, 'pos', ctx, destStart);
  }
  const destEnd = destStart + 3;
  if (idx === destEnd) return ctxChoice(g, ctx, ['filtered', 'masked', 'replace', 'strict']);
  if (idx < destEnd) return _ctxEmpty(ctx);
  const strictUsed = a[destEnd] === 'strict';
  const modePos = strictUsed ? destEnd + 1 : destEnd;
  if (strictUsed && idx === modePos) return ctxChoice(g, ctx, ['filtered', 'masked', 'replace']);
  const modeWord = a[modePos];
  if (modeWord === 'filtered') {
    if (idx === modePos + 1) return _clonePredicateSuggest(g, ctx);
    if (idx === modePos + 2) return ctxChoice(g, ctx, ['force', 'move', 'normal']);
    return _ctxEmpty(ctx);
  }
  if (modeWord === 'replace' || modeWord === 'masked') {
    if (idx === modePos + 1) return ctxChoice(g, ctx, ['force', 'move', 'normal']);
    return _ctxEmpty(ctx);
  }
  return _ctxEmpty(ctx);
}

// /loot 26.3: targets -> tail source (fish|loot|kill|mine)
function _lootToolSuggest(g, ctx) {
  const itemR = itemArgSuggest(g, ctx, ctx.usage);
  const q = ctx.cur.q || '', ql = q.toLowerCase();
  const extra = ['mainhand', 'offhand'].filter((c) => c.toLowerCase().startsWith(ql) && c !== q);
  if (!extra.length) return itemR;
  return buildResult(itemR.list.concat(extra), { at: itemR.at, end: itemR.end, usage: ctx.usage, lastWord: q });
}
function lootSuggest(g, ctx) {
  const a = ctx.argsDone.map((t) => t.w), idx = ctx.argIndex, usage = ctx.usage;
  const SOURCES = ['fish', 'kill', 'loot', 'mine'];
  if (idx === 0) return ctxChoice(g, ctx, ['give', 'insert', 'replace', 'spawn']);
  const sourceAt = (readyIdx, hasCount) => {
    let srcIdx = readyIdx;
    if (hasCount && a[srcIdx] !== undefined && SOURCES.indexOf(a[srcIdx]) < 0) srcIdx++;
    if (idx < srcIdx) return _ctxEmpty(ctx);
    if (idx === srcIdx) return ctxChoice(g, ctx, SOURCES);
    const src = a[srcIdx];
    if (SOURCES.indexOf(src) < 0) return _ctxEmpty(ctx);
    if (src === 'loot') {
      if (idx === srcIdx + 1) return ctxRes(g, ctx, CMD_LOOT_TABLES());
      return _ctxEmpty(ctx);
    }
    if (src === 'kill') {
      if (idx === srcIdx + 1) return entityArgSuggest(g, ctx, usage);
      return _ctxEmpty(ctx);
    }
    if (src === 'fish') {
      if (idx === srcIdx + 1) return ctxRes(g, ctx, CMD_LOOT_TABLES());
      if (idx >= srcIdx + 2 && idx <= srcIdx + 4) return coordResult(g, 'pos', ctx, srcIdx + 2);
      if (idx === srcIdx + 5) return _lootToolSuggest(g, ctx);
      return _ctxEmpty(ctx);
    }
    if (src === 'mine') {
      if (idx >= srcIdx + 1 && idx <= srcIdx + 3) return coordResult(g, 'pos', ctx, srcIdx + 1);
      if (idx === srcIdx + 4) return _lootToolSuggest(g, ctx);
      return _ctxEmpty(ctx);
    }
    return _ctxEmpty(ctx);
  };
  const root = a[0];
  if (root === 'give') {
    if (idx === 1) return entityArgSuggest(g, ctx, usage);
    if (idx >= 2) return sourceAt(2, false);
  } else if (root === 'insert') {
    if (idx >= 1 && idx <= 3) return coordResult(g, 'pos', ctx, 1);
    if (idx >= 4) return sourceAt(4, false);
  } else if (root === 'spawn') {
    if (idx >= 1 && idx <= 3) return coordResult(g, 'vec', ctx, 1);
    if (idx >= 4) return sourceAt(4, false);
  } else if (root === 'replace') {
    if (idx === 1) return ctxChoice(g, ctx, ['block', 'entity']);
    if (a[1] === 'block') {
      if (idx >= 2 && idx <= 4) return coordResult(g, 'pos', ctx, 2);
      if (idx === 5) return _ctxEmpty(ctx); // slot (integer, no suggestions)
      if (idx >= 6) return sourceAt(6, true);
    } else if (a[1] === 'entity') {
      if (idx === 2) return entityArgSuggest(g, ctx, usage);
      if (idx === 3) return _ctxEmpty(ctx); // slot
      if (idx >= 4) return sourceAt(4, true);
    }
  }
  return _ctxEmpty(ctx);
}

// /forceload add|query|remove; ColumnPos (2D integer coordinates)
function forceloadSuggest(g, ctx) {
  const a = ctx.argsDone.map((t) => t.w), idx = ctx.argIndex;
  if (idx === 0) return ctxChoice(g, ctx, ['add', 'query', 'remove']);
  const sub = a[0];
  if (sub === 'remove' && idx === 1) {
    const cr = coordResult(g, 'col', ctx, 1);
    const q = ctx.cur.q || '', ql = q.toLowerCase();
    if ('all'.startsWith(ql) && 'all' !== q) return buildResult(cr.list.concat(['all']), { at: ctx.cur.s, end: ctx.curEnd, usage: ctx.usage, lastWord: q });
    return cr;
  }
  if (sub === 'query') {
    if (idx >= 1 && idx <= 2) return coordResult(g, 'col', ctx, 1);
    return _ctxEmpty(ctx);
  }
  if (sub === 'add' || sub === 'remove') {
    if (idx >= 1 && idx <= 2) return coordResult(g, 'col', ctx, 1);
    if (idx >= 3 && idx <= 4) return coordResult(g, 'col', ctx, 3);
  }
  return _ctxEmpty(ctx);
}

// /place feature|jigsaw|structure|template
function placeSuggest(g, ctx) {
  const a = ctx.argsDone.map((t) => t.w), idx = ctx.argIndex;
  if (idx === 0) return ctxChoice(g, ctx, ['feature', 'jigsaw', 'structure', 'template']);
  const sub = a[0];
  if (idx === 1) {
    if (sub === 'feature') return ctxRes(g, ctx, CMD_FEATURES());
    if (sub === 'jigsaw') return ctxRes(g, ctx, CMD_TEMPLATE_POOLS());
    if (sub === 'structure') return ctxRes(g, ctx, CMD_STRUCTURE_LIST());
    if (sub === 'template') return ctxRes(g, ctx, CMD_TEMPLATES()); // IdentifierArgument.id() + SUGGEST_TEMPLATES
    return _ctxEmpty(ctx);
  }
  if (sub === 'feature' || sub === 'structure') {
    if (idx >= 2 && idx <= 4) return coordResult(g, 'pos', ctx, 2);
    return _ctxEmpty(ctx);
  }
  if (sub === 'jigsaw') {
    if (idx >= 4 && idx <= 6) return coordResult(g, 'pos', ctx, 4);
    return _ctxEmpty(ctx);
  }
  if (sub === 'template') {
    if (idx >= 2 && idx <= 4) return coordResult(g, 'pos', ctx, 2);
    if (idx === 5) return ctxChoice(g, ctx, ['180', 'clockwise_90', 'counterclockwise_90', 'none']);
    if (idx === 6) return ctxChoice(g, ctx, ['front_back', 'left_right', 'none']);
    if (idx === 9) return ctxChoice(g, ctx, ['strict']);
    return _ctxEmpty(ctx);
  }
  return _ctxEmpty(ctx);
}


// /spreadplayers <center> <spreadDistance> <maxRange> [under <maxHeight>] <respectTeams> <targets>
function spreadSuggest(g, ctx) {
  const a = ctx.argsDone.map((t) => t.w), idx = ctx.argIndex;
  if (idx <= 1) return coordResult(g, 'col', ctx, 0);
  if (idx === 4) return ctxChoice(g, ctx, ['false', 'true', 'under']);
  if (idx === 5) return a[4] === 'under' ? _ctxEmpty(ctx) : entityArgSuggest(g, ctx, ctx.usage);
  if (idx === 6 && a[4] === 'under') return ctxChoice(g, ctx, ['false', 'true']);
  if (idx === 7 && a[4] === 'under') return entityArgSuggest(g, ctx, ctx.usage);
  return _ctxEmpty(ctx);
}

// /scoreboard (26.3 tree: objectives, players, operation)
const SB_TEAM_COLORS = ['aqua', 'black', 'blue', 'dark_aqua', 'dark_blue', 'dark_gray', 'dark_green', 'dark_purple', 'dark_red', 'gold', 'gray', 'green', 'light_purple', 'red', 'white', 'yellow'];
const SB_SLOTS = ['below_name', 'list', 'sidebar', ...SB_TEAM_COLORS.map((c) => 'sidebar.team.' + c)];
const SB_CRITERIA = ['air', 'armor', 'deathCount', 'dummy', 'food', 'health', 'level', 'playerKillCount', 'totalKillCount', 'trigger', 'xp', ...SB_TEAM_COLORS.map((c) => 'teamkill.' + c), ...SB_TEAM_COLORS.map((c) => 'killedByTeam.' + c)];
const SB_OPS = ['%=', '*=', '+=', '-=', '/=', '<', '<=', '=', '>', '>=', '><'];
function scoreboardSuggest(g, ctx) {
  const a = ctx.argsDone.map((t) => t.w), idx = ctx.argIndex, usage = ctx.usage;
  const objs = () => (g && g.scoreboard && g.scoreboard.objectives ? Object.keys(g.scoreboard.objectives) : []);
  const holders = () => entityArgSuggest(g, ctx, usage);
  const objsSug = () => ctxSubChoice(g, ctx, objs());
  const fmtChoice = () => ctxChoice(g, ctx, ['blank', 'fixed', 'styled']);
  if (idx === 0) return ctxChoice(g, ctx, ['objectives', 'operation', 'players']);
  if (a[0] === 'objectives') {
    if (idx === 1) return ctxChoice(g, ctx, ['add', 'list', 'modify', 'remove', 'setdisplay']);
    if (a[1] === 'add') {
      if (idx === 3) return ctxSubChoice(g, ctx, SB_CRITERIA);
      return _ctxEmpty(ctx);
    }
    if (a[1] === 'remove') return idx === 2 ? objsSug() : _ctxEmpty(ctx);
    if (a[1] === 'setdisplay') {
      if (idx === 2) return ctxSubChoice(g, ctx, SB_SLOTS);
      if (idx === 3) return objsSug();
      return _ctxEmpty(ctx);
    }
    if (a[1] === 'modify') {
      if (idx === 2) return objsSug();
      if (idx === 3) return ctxChoice(g, ctx, ['displayautoupdate', 'displayname', 'numberformat', 'rendertype']);
      if (idx === 4) {
        if (a[3] === 'displayautoupdate') return ctxChoice(g, ctx, ['false', 'true']);
        if (a[3] === 'rendertype') return ctxChoice(g, ctx, ['hearts', 'integer']);
        if (a[3] === 'numberformat') return fmtChoice();
      }
      return _ctxEmpty(ctx);
    }
    return _ctxEmpty(ctx);
  }
  if (a[0] === 'players') {
    if (idx === 1) return ctxChoice(g, ctx, ['add', 'display', 'enable', 'get', 'list', 'remove', 'reset', 'set']);
    if (a[1] === 'list') return idx === 2 ? holders() : _ctxEmpty(ctx);
    if (a[1] === 'display') {
      if (idx === 2) return ctxChoice(g, ctx, ['name', 'numberformat']);
      if (a[2] === 'name') {
        if (idx === 3) return holders();
        if (idx === 4) return objsSug();
        return _ctxEmpty(ctx);
      }
      if (a[2] === 'numberformat') {
        if (idx === 3) return holders();
        if (idx === 4) return objsSug();
        if (idx === 5) return fmtChoice();
        return _ctxEmpty(ctx);
      }
      return _ctxEmpty(ctx);
    }
    if (a[1] === 'enable') {
      if (idx === 2) return holders();
      if (idx === 3) return objsSug();
      return _ctxEmpty(ctx);
    }
    if (a[1] === 'reset') {
      if (idx === 2) return holders();
      if (idx === 3) return objsSug();
      return _ctxEmpty(ctx);
    }
    if (['add', 'get', 'remove', 'set'].includes(a[1])) {
      if (idx === 2) return holders();
      if (idx === 3) return objsSug();
      return _ctxEmpty(ctx);
    }
    return _ctxEmpty(ctx);
  }
  if (a[0] === 'operation') {
    if (idx === 1) return holders();
    if (idx === 2) return objsSug();
    if (idx === 3) return ctxChoice(g, ctx, SB_OPS);
    if (idx === 4) return holders();
    if (idx === 5) return objsSug();
    return _ctxEmpty(ctx);
  }
  return _ctxEmpty(ctx);
}

// /teleport & /tp: location coordinates OR entity, targets + location + rotation/facing...
function teleportSuggest(g, ctx) {
  const a = ctx.argsDone.map((t) => t.w), idx = ctx.argIndex, q = ctx.cur.q, usage = ctx.usage;
  const curTok = ctx.before.slice(ctx.cur.s, ctx.cursor);
  const isSelStart = (w) => w && (w.startsWith('@') || /^[a-zA-Z_]/.test(w));
  const coordOrSel = (coordKind, groupStart, startToken) => {
    if (startToken) {
      const first = startToken;
      const input = ctx.before.slice(first.s, ctx.cursor);
      return coordSuggestRaw(g, coordKind, input, first.s, ctx.cursor, usage);
    }
    return coordSuggestRaw(g, coordKind, curTok, ctx.cur.s, ctx.cursor, usage);
  };
  const entityList = () => {
    if (curTok.startsWith('@')) {
      if (curTok.includes('[')) { const r = selectorSuggestToken(g, curTok, ctx.cur.s, ctx.cursor, ctx.curEnd); if (r) return { ...r, usage }; }
      if (CMD_SEL.includes(curTok)) return { ...buildResult(['['], { at: ctx.cursor, end: ctx.cursor, usage, lastWord: '' }), usage };
      return { ...selectorBaseSuggest(g, q, ctx.cur.s, ctx.curEnd, q), usage };
    }
    return selectorBaseSuggest(g, q, ctx.cur.s, ctx.curEnd, q);
  };
  const selSug = entityList();
  const coordSug = coordSuggestRaw(g, 'vec', idx === 0 ? curTok : curTok, ctx.cur.s, ctx.cursor, usage);
  if (idx === 0) {
    if (curTok.startsWith('@') || curTok.startsWith('~') || curTok.startsWith('^') || /^[+-]?(?:\d|\.\d)/.test(curTok)) {
      if (curTok.startsWith('@') || curTok.includes('[')) return { ...selSug, usage };
      return { ...coordSug, usage };
    }
    return buildResult([...selSug.list, ...coordSug.list], { at: ctx.cur.s, end: ctx.curEnd, usage, lastWord: q });
  }
  // first argument was coordinates -> three-word location branch only
  if (coordlike(a[0])) {
    if (idx >= 1 && idx <= 2) return coordSuggestRaw(g, 'vec', ctx.before.slice(ctx.argsDone[0].s, ctx.cursor), ctx.argsDone[0].s, ctx.cursor, usage);
    return { list: [], at: ctx.cur.s, end: ctx.curEnd, usage };
  }
  if (!isSelStart(a[0])) return { list: [], at: ctx.cur.s, end: ctx.curEnd, usage };
  // selected targets branch: second argument is destination entity or location vec3
  if (idx === 1) {
    if (curTok.startsWith('@') || curTok.includes('[')) return { ...selSug, usage };
    if (coordlike(curTok) || curTok.startsWith('~') || curTok.startsWith('^')) return { ...coordSug, usage };
    return buildResult([...selSug.list, ...coordSug.list], { at: ctx.cur.s, end: ctx.curEnd, usage, lastWord: q });
  }
  // second argument entity destination -> terminal
  if (!coordlike(a[1])) return { list: [], at: ctx.cur.s, end: ctx.curEnd, usage };
  if (idx <= 3) return coordSuggestRaw(g, 'vec', ctx.before.slice(ctx.argsDone[1].s, ctx.cursor), ctx.argsDone[1].s, ctx.cursor, usage);
  // after location coordinates: rotation (no listSuggestions) or 'facing'
  if (idx === 4) {
    const cands = ['facing'].filter((c) => c.startsWith(q.toLowerCase()) && c !== q);
    return buildResult(cands, { at: ctx.cur.s, end: ctx.curEnd, usage, lastWord: q });
  }
  if (a[4] === 'facing' && idx === 5) {
    if (curTok.startsWith('@')) return { ...selSug, usage };
    const lits = ['entity'].filter((c) => c.startsWith(q.toLowerCase()) && c !== q);
    const cr = coordSuggestRaw(g, 'vec', curTok, ctx.cur.s, ctx.cursor, usage).list;
    return buildResult([...lits, ...cr], { at: ctx.cur.s, end: ctx.curEnd, usage, lastWord: q });
  }
  if (a[4] === 'facing' && a[5] === 'entity') {
    if (idx === 6) return { ...selSug, usage };
    if (idx === 7) return buildResult(['eyes', 'feet'].filter((c) => c.startsWith(q.toLowerCase()) && c !== q), { at: ctx.cur.s, end: ctx.curEnd, usage, lastWord: q });
  }
  return { list: [], at: ctx.cur.s, end: ctx.curEnd, usage };
}

// ---- the chat box: vanilla-style suggestion list, inline ghost suffix, cycling, scrolling ----
(() => {
  const _layout = ChatScreen.prototype.layout, _draw = ChatScreen.prototype.draw;
  ChatScreen.prototype.layout = function () {
    _layout.call(this);
    const el = this.game.ui.input, prev = el.onkeydown;
    this.sug = null; this.sugState = null; this.sugKey = null; this.sugGhost = ''; this.sugDismissed = null;
    const self = this;
    this._origInput = el.oninput;
    el.oninput = () => { self.sugDismissed = null; if (self._origInput) self._origInput(); self.sugKey = null; self.syncSug(); };
    el.onkeydown = (e) => {
      self.syncSug();
      const st = self.sugState;
      if (st && st.list.length) {
        if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
          e.preventDefault(); e.stopPropagation();
          self.sugCycle(e.key === 'ArrowUp' ? -1 : 1); st.tabCycles = false; return;
        }
        if (e.key === 'Tab' && !e.altKey && !e.ctrlKey && !e.metaKey) {
          e.preventDefault(); e.stopPropagation();
          if (st.tabCycles) self.sugCycle(e.shiftKey ? -1 : 1);
          self.sugUse(); return;
        }
        if (e.key === 'Escape') {
          e.preventDefault(); e.stopPropagation();
          self.sugDismissed = el.value || '';
          self.closeSug(); return;
        }
      }
      if (e.key === 'Tab') { e.preventDefault(); e.stopPropagation(); return; }
      if (e.key === 'Enter' && el.value.trim() === '/help') { e.preventDefault(); e.stopPropagation(); self.game.ui.close(); self.game.ui.open(new CommandHelpScreen(self.game)); return; }
      prev(e);
    };
    this.sugKey = null;
    this.syncSug();
  };
  ChatScreen.prototype.closeSug = function () {
    const el = this.game.ui.input;
    if (el) this.sugKey = (el.value || '') + '\u0000' + (el.selectionStart == null ? (el.value || '').length : el.selectionStart);
    this.sugState = null; this.sug = null; this.sugGhost = '';
  };
  ChatScreen.prototype.syncSug = function () {
    const ui = this.game.ui, el = ui.input;
    if (!el || el.style.display === 'none') { this.closeSug(); return; }
    const v = el.value || '';
    if (this.sugDismissed === v) { this.sugState = null; this.sug = null; this.sugGhost = ''; return; }
    const caret = el.selectionStart == null ? v.length : el.selectionStart;
    const key = v + '\u0000' + caret;
    if (key === this.sugKey) return; // typed the same / kept after Tab
    this.sugKey = key;
    const r = v.startsWith('/') ? cmdSuggest(this.game, v, 0, caret) : null;
    if (!r || (!r.list.length && !r.usage)) { this.closeSug(); this.sugKey = key; return; }
    this.sug = r;
    if (r.list.length) {
      this.sugState = { list: r.list, at: r.at, end: r.end, base: v, sel: 0, offset: 0, tabCycles: false, originalBase: v };
      this.updateGhost();
    } else {
      this.sugState = null;
      this.sugGhost = '';
    }
  };
  ChatScreen.prototype.sugApplyText = function (cand) {
    const st = this.sugState, el = this.game.ui.input;
    return st.base.slice(0, st.at) + cand + st.base.slice(st.end);
  };
  ChatScreen.prototype.updateGhost = function () {
    const st = this.sugState, el = this.game.ui.input;
    if (!st || !st.list.length) { this.sugGhost = ''; return; }
    const cand = st.list[st.sel];
    const applied = this.sugApplyText(cand);
    const cur = el.value;
    this.sugGhost = applied.startsWith(cur) ? applied.slice(cur.length) : '';
  };
  ChatScreen.prototype.sugCycle = function (dir) {
    const st = this.sugState; if (!st || !st.list.length) return;
    const n = st.list.length;
    st.sel = ((st.sel + dir) % n + n) % n;
    const nShown = Math.min(10, n);
    if (st.sel < st.offset) st.offset = Math.max(0, Math.min(n - nShown, st.sel));
    else if (st.sel >= st.offset + 10) st.offset = Math.max(0, Math.min(n - nShown, st.sel - 10 + 1));
    this.updateGhost();
  };
  ChatScreen.prototype.sugUse = function () {
    const st = this.sugState, el = this.game.ui.input;
    if (!st || !st.list.length) return;
    const cand = st.list[st.sel];
    const applied = this.sugApplyText(cand);
    el.value = applied;
    this.draft = applied; // Tab 补全/点候选只改 el.value 不触发 oninput，草稿要同步，窗口缩放重新布局时不能回退
    const caret = st.at + cand.length;
    try { el.setSelectionRange(caret, caret); } catch (e) { }
    st.tabCycles = true;
    this.sugKey = applied + '\u0000' + caret;
    const nShown = Math.min(10, st.list.length);
    if (st.sel < st.offset) st.offset = Math.max(0, Math.min(st.list.length - nShown, st.sel));
    else if (st.sel >= st.offset + 10) st.offset = Math.max(0, Math.min(st.list.length - nShown, st.sel - 9));
    this.updateGhost();
  };
  ChatScreen.prototype.fitSuggestion = function (t, maxW) {
    if (Font.width(t) <= maxW) return t;
    let s = t;
    while (s.length && Font.width(s + '…') > maxW) s = s.slice(0, -1);
    return s + '…';
  };
  ChatScreen.prototype.sugBox = function (ui) {
    const st = this.sugState; if (!st || !st.list.length) return null;
    const el = ui.input, b = ui.inputBox || { x: 2, y: ui.h - 14, w: ui.w - 4, h: 12 };
    const v = el.value || '';
    const maxW = Math.max(24, ui.w - 4);
    const n = Math.min(10, st.list.length);
    const offset = Math.max(0, Math.min(st.offset, st.list.length - n));
    const shown = st.list.slice(offset, offset + n);
    const w = Math.min(maxW, Math.max(...shown.map((t) => Font.width(t))) + 4); // 文字两侧留 1/3 像素，不能被 fitSuggestion 截成 “…”)
    // vanilla: x = clamp(input.getScreenX(range.start), 0, input.getScreenX(0)+innerWidth-maxWidth)
    const textX = b.x + 2 + Font.width(v.slice(0, st.at));
    const right = (b.x + 2) + Math.max(0, b.w - 4) - w;
    const x = Math.max(2, Math.min(Math.max(b.x + 2, textX), Math.max(b.x + 2, right)));
    const y0 = ui.h - 15; // bottom of the list, 1px above the 12px-high input box
    const y = y0 - n * 12;
    return { n, offset, shown, w, x, y, bottom: y0, rowH: 12 };
  };
  ChatScreen.prototype.draw = function (ui) {
    _draw.call(this, ui);
    this.syncSug();
    const st = this.sugState, el = ui.input, v = el.value || '';
    const c = ui.ctx;
    // ghost suffix is drawn by UI.drawInputText (reads screen.sugGhost)
    if (!st || !st.list.length) {
      // usage line only when there is no suggestion window (vanilla)
      if (this.sug && this.sug.usage && !st) {
        const u = this.sug.usage, w = Math.min(ui.w - 6, Font.width(u) + 5);
        const x = Math.max(2, Math.min(ui.w - w - 3, 2 + Font.width(v.slice(0, this.sug.at))));
        const yy = ui.h - 27;
        c.fillStyle = 'rgba(0,0,0,0.8)'; c.fillRect(x - 1, yy - 2, w, 12);
        Font.draw(c, this.fitSuggestion(u, w - 3), x + 1, yy, '#AAAAAA');
      }
      return;
    }
    const box = this.sugBox(ui); if (!box) return;
    this.sugRect = box;
    // list background and rows (vanilla fill -805306368 ~ rgba(0,0,0,0.5), text gray/yellow)
    const listX = box.x - 1;
    if (box.offset > 0) { c.fillStyle = '#000000'; c.fillRect(listX, box.y - 1, box.w, 1); c.fillStyle = '#FFFFFF'; for (let k = 0; k < box.w; k += 2) c.fillRect(listX + k, box.y - 1, 1, 1); }
    if (box.offset + box.n < st.list.length) { c.fillStyle = '#000000'; c.fillRect(listX, box.y + box.n * 12, box.w, 1); c.fillStyle = '#FFFFFF'; for (let k = 0; k < box.w; k += 2) c.fillRect(listX + k, box.y + box.n * 12, 1, 1); }
    // mouse hover selects like vanilla (only when mouse is inside list and moved)
    const mouse = ui.mouse || { x: -1, y: -1 };
    if (mouse.x > listX && mouse.x < listX + box.w && mouse.y > box.y && mouse.y < box.y + box.n * 12) {
      const line = Math.floor((mouse.y - box.y) / 12) + box.offset;
      if (line >= 0 && line < st.list.length && line !== st.sel) { st.sel = line; st.tabCycles = false; this.updateGhost(); }
    }
    for (let k = 0; k < box.n; k++) {
      const yy = box.y + k * 12;
      c.fillStyle = 'rgba(0,0,0,0.5)'; c.fillRect(listX, yy, box.w, 12);
      const idx = box.offset + k, text = this.fitSuggestion(st.list[idx], box.w - 3);
      Font.draw(c, text, box.x + 1, yy + 2, idx === st.sel ? '#FFFF00' : '#AAAAAA');
    }
  };
  // wheel scrolls the suggestion window while the pointer is over it; otherwise vanilla chat history scroll
  const _wheel = ChatScreen.prototype.wheel;
  ChatScreen.prototype.wheel = function (ui, dy) {
    const st = this.sugState, box = this.sugRect;
    if (st && box && st.list.length > 10) {
      const m = ui.mouse || { x: -1, y: -1 };
      if (m.x > box.x - 1 && m.x < box.x - 1 + box.w && m.y > box.y && m.y < box.y + box.n * 12) {
        const maxOff = Math.max(0, st.list.length - 10);
        st.offset = Math.max(0, Math.min(maxOff, st.offset - Math.sign(dy)));
        return;
      }
    }
    if (_wheel) _wheel.call(this, ui, dy);
  };
  const _md = ChatScreen.prototype.mouseDown;
  ChatScreen.prototype.mouseDown = function (ui, mx, my, button, shift) {
    const st = this.sugState, box = this.sugRect;
    if (st && st.list.length && button === 0 && box) {
      if (mx > box.x - 1 && mx < box.x - 1 + box.w && my > box.y && my < box.y + box.n * 12) {
        const line = Math.floor((my - box.y) / 12) + box.offset;
        if (line >= 0 && line < st.list.length) {
          st.sel = line; this.updateGhost(); this.sugUse(); ui.input.focus();
        }
        return;
      }
    }
    if (_md) return _md.call(this, ui, mx, my, button, shift);
  };
})();

// ---- /help: every command and what it does, a page at a time; a click puts it in the chat box ----
class CommandHelpScreen extends MenuScreen {
  constructor(game) { super(game, '命令'); this.page = 0; this.titleY = 6; }
  layout() {
    const ui = this.game.ui, g = this.game, list = cmdList(g), cx = ui.w / 2;
    const per = Math.max(4, Math.floor((ui.h - 90) / 22)), pages = Math.ceil(list.length / per);
    this.page = clamp(this.page, 0, pages - 1);
    const bw = Math.min(420, ui.w - 20);
    this.widgets = list.slice(this.page * per, this.page * per + per).map((c, i) => ({
      x: cx - bw / 2, y: 44 + i * 22, w: bw, h: 20, label: Font.width(c[1] + '   ' + c[2]) < bw - 12 ? c[1] + '   ' + c[2] : c[1], tip: [c[2], '点击填入聊天框'],
      onClick: () => { ui.close(); ui.open(new ChatScreen(g, '/' + c[0] + ((c[3] && c[3].length) ? ' ' : ''))); },
    }));
    const y = ui.h - 30, nar = ui.w < 320;
    if (pages > 1) {
      if (nar) {
        this.widgets.push({ x: 6, y, w: 36, h: 20, label: '<', enabled: this.page > 0, onClick: () => { this.page--; this.layout(); } });
        this.widgets.push({ x: ui.w - 6 - 36, y, w: 36, h: 20, label: '>', enabled: this.page < pages - 1, onClick: () => { this.page++; this.layout(); } });
      } else {
        this.widgets.push({ x: cx - 150, y, w: 70, h: 20, label: '<', enabled: this.page > 0, onClick: () => { this.page--; this.layout(); } });
        this.widgets.push({ x: cx + 80, y, w: 70, h: 20, label: '>', enabled: this.page < pages - 1, onClick: () => { this.page++; this.layout(); } });
      }
      this.widgets.push({ text: `${this.page + 1} / ${pages}`, x: cx, y: y - 11, color: '#AAAAAA' });
    }
    this.widgets.push({ x: nar ? 46 : cx - 70, y, w: nar ? ui.w - 92 : 140, h: 20, label: '完成', onClick: () => ui.close() });
  }
  drawExtra(ui) { Font.center(ui.ctx, fitText(this.game.net ? '服务器上能不能用由服务器决定' : (this.game.cheats ? '' : '这个世界没有开作弊，只有 /help /seed 等可用'), ui.w - 8), ui.w / 2, 20, '#AAAAAA'); }
}