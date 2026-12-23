# Recursos de Audio de Isla Primitiva

El sistema de audio (`public/js/audio/`) ya incluye **80 archivos reales `.wav` (16-bit PCM, originales libres de derechos)** listos para reproducirse en el navegador, registrados en `manifest.json`:

1. **Listo para escuchar desde el inicio:** música medieval (`music/medieval_exploration.wav`, `medieval_forest.wav`, `medieval_night.wav`, `medieval_combat.wav`), ambiente (`ambient/`), armas y combate (`weapons/`, `combat/`), herramientas (`tools/`), pasos por superficie (`footsteps/`), personaje (`characters/`), animales (`animals/`) y UI (`ui/`).
2. **Reemplazo sencillo:** si querés sustituir cualquier pista o efecto por otro archivo `.ogg`, `.mp3` o `.wav` con licencia compatible (CC0 / CC-BY de [OpenGameArt](https://opengameart.org/), [Freesound CC0](https://freesound.org/) o [Kenney](https://kenney.nl/assets)), solo reemplazá el archivo o actualizá su ruta en `manifest.json` sin tocar código.

## Estructura de carpetas

- `music/` — Pistas musicales medievales instrumentales (flauta, laúd, violín antiguo, tambores).
- `ambient/` — Sonidos de ambiente (viento, lluvia, truenos, bosque, pájaros, nieve, agua, noche).
- `weapons/` — Espadas, escudos, arcos, hachas, lanzas, martillos, cuchillos e impactos.
- `tools/` — Minería, tala, carpintería, construcción, forja, yunque, fundición, pesca y cultivo.
- `characters/` — Pasos por superficie, saltos, respiración, comer/beber, daño, muerte y equipo.
- `animals/` — Voces y reacciones de animales domésticos y salvajes.
- `ui/` — Monedas de oro, subida de nivel y confirmaciones sutiles.

## Ejemplo de `manifest.json` para cargar archivos reales

```json
{
  "music": [
    "music/medieval_meadow.ogg",
    "music/medieval_forest.ogg",
    "music/medieval_village.ogg",
    "music/medieval_night.ogg"
  ],
  "ambient": {},
  "sfx": {
    "ambient_bird": ["ambient/bird_1.ogg", "ambient/bird_2.ogg"],
    "ambient_thunder": ["ambient/thunder_1.ogg", "ambient/thunder_2.ogg"],

    "sword_draw": ["weapons/sword_draw.ogg"],
    "sword_sheathe": ["weapons/sword_sheathe.ogg"],
    "sword_swing": ["weapons/sword_swing_1.ogg", "weapons/sword_swing_2.ogg"],
    "axe_swing": ["weapons/axe_swing.ogg"],
    "spear_thrust": ["weapons/spear_thrust.ogg"],
    "hammer_swing": ["weapons/hammer_swing.ogg"],
    "knife_slash": ["weapons/knife_slash.ogg"],
    "punch_whoosh": ["weapons/punch_whoosh.ogg"],
    "bow_draw": ["weapons/bow_release.ogg"],
    "hit_sword_clash": ["weapons/sword_clash_1.ogg", "weapons/sword_clash_2.ogg"],
    "hit_armor": ["weapons/hit_armor.ogg"],
    "hit_shield_metal": ["weapons/shield_metal.ogg"],
    "hit_shield_wood": ["weapons/shield_wood.ogg"],
    "hit_wood": ["weapons/hit_wood.ogg"],
    "hit_stone": ["weapons/hit_stone.ogg"],
    "hit_flesh": ["weapons/hit_flesh.ogg"],
    "shield_equip": ["weapons/shield_equip.ogg"],

    "mine_rock": ["tools/mine_rock_1.ogg", "tools/mine_rock_2.ogg"],
    "mine_ore": ["tools/mine_ore_1.ogg", "tools/mine_ore_2.ogg"],
    "chop_wood": ["tools/chop_wood_1.ogg", "tools/chop_wood_2.ogg"],
    "build_madera": ["tools/build_wood.ogg"],
    "build_piedra": ["tools/build_stone.ogg"],
    "craft_wood": ["tools/craft_wood.ogg"],
    "craft_forge": ["tools/anvil_forge.ogg"],
    "craft_anvil": ["tools/anvil_forge.ogg"],
    "craft_smelt": ["tools/furnace_smelt.ogg"],
    "farm_plant": ["tools/farm_till.ogg"],
    "farm_water": ["tools/farm_water.ogg"],
    "farm_harvest": ["tools/farm_harvest.ogg"],
    "fish_cast": ["tools/fish_cast.ogg"],
    "fish_bite": ["tools/fish_bite.ogg"],
    "fish_reel": ["tools/fish_reel.ogg"],
    "fish_catch": ["tools/fish_catch.ogg"],

    "step_pasto": ["characters/step_grass_1.ogg", "characters/step_grass_2.ogg"],
    "step_tierra": ["characters/step_dirt_1.ogg", "characters/step_dirt_2.ogg"],
    "step_piedra": ["characters/step_stone_1.ogg", "characters/step_stone_2.ogg"],
    "step_madera": ["characters/step_wood_1.ogg", "characters/step_wood_2.ogg"],
    "step_nieve": ["characters/step_snow_1.ogg", "characters/step_snow_2.ogg"],
    "step_agua": ["characters/step_water_1.ogg", "characters/step_water_2.ogg"],
    "jump": ["characters/jump.ogg"],
    "eat": ["characters/eat.ogg"],
    "drink": ["characters/drink.ogg"],
    "hurt": ["characters/hurt.ogg"],
    "death": ["characters/death.ogg"],
    "equip_metal": ["characters/equip_armor_metal.ogg"],
    "equip_cloth": ["characters/equip_cloth.ogg"],

    "animal_vaca": ["animals/cow.ogg"],
    "animal_caballo": ["animals/horse.ogg"],
    "animal_gallina": ["animals/chicken.ogg"],
    "animal_oveja": ["animals/sheep.ogg"],
    "animal_cerdo": ["animals/pig.ogg"],
    "animal_cabra": ["animals/goat.ogg"],
    "animal_lobo": ["animals/wolf.ogg"],
    "animal_oso": ["animals/bear.ogg"],
    "animal_jabali": ["animals/boar.ogg"],
    "animal_perro": ["animals/dog.ogg"],

    "ui_gold": ["ui/gold_coin.ogg"],
    "ui_levelup": ["ui/level_up.ogg"]
  }
}
```
