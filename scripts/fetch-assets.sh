#!/usr/bin/env bash
# GALACTIC — reproducible asset pipeline.
#
# Downloads every third-party graphical/audio asset from its (mirrored) public
# source, converts it to a web-friendly format and writes it to public/assets.
# Licenses and attribution for every pack are recorded in ASSET_CREDITS.md.
#
# The processed assets are committed to the repository, so you only need to run
# this if you want to rebuild them from source.
#
# Usage: bash scripts/fetch-assets.sh [workdir]
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
WORK="${1:-$ROOT/.asset-src}"
OUT="$ROOT/public/assets"
GT="npx --prefix $ROOT gltf-transform"
mkdir -p "$WORK" "$OUT"/{ships,colony,city,kenney,nature,textures/ground,textures/planets,textures/sky,textures/fx,audio/ui,audio/sfx}
cd "$WORK"

clone() { # clone <url> <dir> [sparse paths...]
  local url="$1" dir="$2"; shift 2
  [ -d "$dir" ] && return 0
  if [ "$#" -gt 0 ]; then
    GIT_LFS_SKIP_SMUDGE=1 git clone --depth 1 --filter=blob:none --sparse "$url" "$dir"
    git -C "$dir" sparse-checkout set "$@"
  else
    GIT_LFS_SKIP_SMUDGE=1 git clone --depth 1 "$url" "$dir"
  fi
}
raw() { # raw <owner/repo/ref/path> <out>
  [ -s "$2" ] || curl -sfL "https://raw.githubusercontent.com/$1" -o "$2"
}

echo "== 1. Quaternius — Ultimate Spaceships Pack (CC0)"
clone https://github.com/yolanother/QuaterniusUltimateSpaceships.git quaternius-ships
for d in quaternius-ships/*/; do
  n=$(basename "$d"); l=$(echo "$n" | tr 'A-Z' 'a-z')
  [ -f "$d/glTF/$n.gltf" ] || continue
  $GT optimize "$d/glTF/$n.gltf" "$OUT/ships/$l.glb" --compress meshopt \
      --texture-compress webp --texture-size 1024 --simplify false
  # five faction colour variants per hull, swapped at runtime
  for c in Blue Green Orange Purple Red; do
    node -e "require('$ROOT/node_modules/sharp')('$d/Textures/${n}_$c.png').resize(1024).webp({quality:88}).toFile('$OUT/ships/${l}_$(echo $c|tr A-Z a-z).webp')"
  done
done

echo "== 2. KayKit — Space Base Bits & City Builder Bits (CC0, Kay Lousberg)"
clone https://github.com/KayKit-Game-Assets/KayKit-Space-Base-Bits-1.0.git kaykit-space
clone https://github.com/KayKit-Game-Assets/KayKit-City-Builder-Bits-1.0.git kaykit-city
for f in $(find -L kaykit-space -path '*Assets/gltf/*.gltf'); do
  $GT optimize "$f" "$OUT/colony/$(basename "$f" .gltf).glb" --compress meshopt --texture-compress webp --simplify false >/dev/null
done
for f in $(find -L kaykit-city -path '*Assets/gltf/*.gltf'); do
  $GT optimize "$f" "$OUT/city/$(basename "$f" .gltf).glb" --compress meshopt --texture-compress webp --simplify false >/dev/null
done

echo "== 3. Kenney — Space Kit 2.0 (CC0) [Collada; mirror: series-ai/jam-ready-assets]"
clone https://github.com/series-ai/jam-ready-assets.git jam-ready kenney-space-kit
KDAE="jam-ready/kenney-space-kit/3D/space-scifi/Models/DAE format"
for m in hangar_largeA hangar_largeB hangar_roundA hangar_roundGlass hangar_smallA satelliteDish_large \
         satelliteDish_detailed turret_double turret_single rocket_baseA rocket_fuelA rocket_topA rocket_finsA \
         craft_cargoA craft_cargoB craft_miner craft_speederA craft_speederB craft_racer gate_complex machine_generatorLarge \
         machine_wireless meteor_detailed meteor rock_crystalsLargeA rock_largeA structure_detailed \
         monorail_trackStraight monorail_trainPassenger monorail_trainFront pipe_ringHigh rover; do
  cp "$KDAE/$m.dae" "$OUT/kenney/$m.dae"
done

echo "== 3b. Kenney — Nature Kit 2.1 (CC0) [Collada; same mirror]"
git -C jam-ready sparse-checkout add kenney-nature-kit
NDAE="jam-ready/kenney-nature-kit/3D/nature/Models/DAE format"
for m in tree_default tree_oak tree_detailed tree_tall tree_fat tree_default_dark tree_oak_dark tree_detailed_fall tree_pineTallA_detailed \
         tree_pineTallB_detailed tree_pineRoundA tree_pineRoundC tree_pineDefaultA tree_palmTall tree_palmDetailedTall tree_palmBend tree_cone \
         tree_cone_dark tree_plateau tree_blocks tree_thin plant_bush plant_bushLarge plant_bushDetailed grass grass_large grass_leafsLarge \
         flower_purpleA flower_redA flower_yellowA rock_largeA rock_largeB rock_largeC rock_largeD rock_largeE rock_tallA rock_tallB rock_tallC \
         rock_tallE stone_tallA stone_tallB stone_largeA stone_largeC cactus_short cactus_tall crops_wheatStageB crops_cornStageD crops_leafsStageB \
         crops_bambooStageB crops_dirtDoubleRow mushroom_redTall mushroom_tanTall mushroom_redGroup log_large stump_old statue_obelisk statue_column; do
  cp "$NDAE/$m.dae" "$OUT/nature/$m.dae"
done

echo "== 4. Kenney — Particle Pack (CC0) [mirror: devloglogan/MultiplayerFPSTutorial]"
clone https://github.com/devloglogan/MultiplayerFPSTutorial.git kenney-particles addons/kenney_particle_pack
for p in smoke_01 smoke_04 smoke_07 smoke_08 smoke_10 flare_01 light_01 light_02 light_03 star_06 star_07 \
         circle_05 trace_01 spark_05 twirl_02 magic_02; do
  node -e "require('$ROOT/node_modules/sharp')('kenney-particles/addons/kenney_particle_pack/$p.png').resize(256).png().toFile('$OUT/textures/fx/$p.png')"
done

echo "== 5. Kenney — Sci-Fi Sounds & UI Audio (CC0) [mirror: shoemoney/commander-in-chief]"
clone https://github.com/shoemoney/commander-in-chief.git kenney-audio assets/cc0_extra/sfx_scifi assets/cc0_extra/sfx_ui assets/cc0_extra/ground
mkdir -p "$OUT/textures/ground" "$OUT/nature"
cp kenney-audio/assets/cc0_extra/ground/*.png "$OUT/textures/ground/"   # ambientCG ground set (CC0)
cp kenney-audio/assets/cc0_extra/sfx_ui/*.ogg "$OUT/audio/ui/"
cp kenney-audio/assets/cc0_extra/sfx_scifi/*.ogg "$OUT/audio/sfx/"

echo "== 6. Solar System Scope textures (CC BY 4.0) [mirrors on GitHub]"
T="$WORK/sss"; mkdir -p "$T"
clone https://github.com/LDCastroverde/SolarSystem-Planet-Textures.git sss-ldc
cp sss-ldc/PlanetTextures/*.jpg "$T/"
for f in 2k_ceres_fictional 2k_eris_fictional 2k_haumea_fictional 2k_makemake_fictional 2k_earth_daymap 2k_moon 2k_jupiter 2k_neptune; do
  raw "colinmbo/Space-Shooter/HEAD/$f.jpg" "$T/$f.jpg"
done
for f in 8k_earth_clouds 8k_earth_nightmap 8k_stars_milky_way; do
  raw "1kaian1/PlanetDemo/HEAD/textures/$f.jpg" "$T/$f.jpg"
done
node "$ROOT/scripts/process-textures.mjs" "$T" "$OUT/textures"

echo "== 7. UI icons from game-icons.net (CC BY 3.0) via @iconify-json/game-icons"
node "$ROOT/scripts/build-icons.mjs"

echo "Done. Assets written to $OUT"
