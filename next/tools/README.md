# 样板的制作工具

玩家用不到这里的任何东西，构建时也不会打包。

- `lab.html`：开发时打开 `http://localhost:5173/next/tools/lab.html?t=high`，在控制台用 `shot(位置, 看向)`、`mk()` / `pose({...})`（敌人）、`mv()` / `vshot({...})`（第一人称）逐帧看效果。
- `lab.html?map=harbor|oldtown|yard|snow` 选地图。控制台执行 `capture([x, y, z])`：在这个位置重拍反射全景，返回 512×256 RGBA 的 base64，存成无损 WebP 覆盖 `public/next/map/<地图>/env.webp`。改了地图或光照后要重拍。
- `standalone.mjs`：`node next/tools/standalone.mjs 输出.html`，打包成双击就能玩的单个 HTML。
- `art/`：素材流水线（Blender 5.3 的 Python 模块 `bpy`，外加 pillow、numpy、pyoidn；Node 侧用 gltf-transform、meshoptimizer、sharp）。脚本里的路径是制作时的 `/home/user/art`，重跑前要改。

流水线顺序：

1. `fetch.py`、`hero2k.py` 从 Poly Haven 下载模型、贴图、天空。
2. 大地图：`map_harbor.py`、`map_oldtown.py` 用 `mapkit.py` 的部件库摆场景，每个脚本就是一张地图；`bakemap.py <地图> 3072 24 <步骤>` 依次跑 `uv`、`probe`、`vc`、`lm:b_ind`、`lm:b_sky`（4 核共约 15 分钟）；`exportmap.py <地图>` 输出 `next/core/maps/<地图>.js`（碰撞、出生点）、天空、探针和光照贴图；`mapx.mjs <地图>` 压缩几何和贴图，贴图放进各地图共用的 `public/next/map/{hi,lo}`；最后 `capture` 重拍反射，再在 `next/core/maps/index.js` 登记（`menu` 是主菜单里人物的站位、朝向和专用灯光，左侧七米内别有东西挡镜头；灯光各项的含义写在该文件开头），并从高处拍一张 768×432 的 `thumb.webp` 给选图用。
   导出后跑 `mapfix.mjs <地图>`：删掉部件叠在一起时烘黑的面，并写出 `open.bin`（地面哪里露天，水花靠它和画面上的水洼对上），再跑 `maplo.mjs`。
   雪山基地（5v5，128×96 米）单独一套：`snow_plan.py` 是平面、高度场和碰撞（生成 `next/core/maps/snow_geo.js`）；`snow_tex.py` 画脚印车辙、冰、标牌等贴图，`sky_snow.py` 做天空和远山；`map_snow.py` 摆场景（雪地、山、岩壁、冰洞在 `snow_land.py`，道具 `snow_props.py`，室内 `snow_more.py`，收尾 `snow_fin.py`）。
   然后 `bakemap.py snow 4096 48 <步骤>` 依次 `uv`、`probe`、`vc`、`gr:b_ind`、`gr:b_sky`、`lm:b_ind`、`lm:b_sky`（4 核约 1 小时；雪地有自己的一张光照图 `gr`），`exportmap.py snow mesh`、`exportmap.py snow probes`，`mapx.mjs snow`、`maplo.mjs snow`，最后 `snow_pack.py all`。
   改了布局后跑 `node test/rounds.mjs`；反射全景 `env`、`env.cave`、`env.hall` 用 `lab.html?map=snow` 的 `capture()` 重拍。
   画面上的雪、冰、湿地面在 `next/client/snow.js`，飘雪、脚印、呼气在 `snowfx.js`。
   布局或模型改过以后，最后跑 `node next/tools/fit-colliders.mjs <地图>`：给顶棚、横梁、屋檐、路灯这些看得见却没有碰撞的部件补上碰撞，写进 `next/core/maps/fit.js`；再用 `node test/clip.mjs <地图>` 确认没有穿模和瞬移。旧厂院同样要跑。
   远景（玩家走不到的城市、山、港口、船）是单独一层，和地图互不影响：`vistatex.py all` 烘 30 种立面、屋顶、山石、树的贴图，`vistatex.py pack` 拼成 `public/next/vista/`；`vista_harbor.py`、`vista_oldtown.py`、`vista_yard.py` 用 `vistakit.py` 的部件搭场景；
   `vistabake.py <地图> 24` 烘光（约 3 分钟）；把 `vista.mjs` 复制到装了 gltf-transform、meshoptimizer、sharp 的目录里跑 `node vista.mjs <地图>`，写出 `vista.glb`、`vista.lm.webp`、`vista.sun.webp`。运行时在 `client/vista.js`；新加地图要在它的 `AIR` 里登记。
   只改颜色不用重烘；挪动或增减了东西就要重烘，否则光照对不上。地图里原来的平涂远景由 `assets.js` 的 `OLD` 在载入时剔掉。
3. 旧厂院是单挑模式（1v1、2v2）的专用地图，不在死斗的 `MAPS` 里，点位、占领区和 AI 路线手写在 `next/core/maps/duel.js`。它用单独一套脚本：`build_map.py`（布局）、`yardcol.mjs`（碰撞写进 `yard.js`）、`node test/duel.mjs`（两头胜率、视线、规则）、`bake.py 2048 48`（4 核约 20 分钟）、`export_map.py`；
   把 `out/map_raw.glb` 复制成 `out/yard_raw.glb`，写好 `out/yard_meta.json`（`tints`、`texs`，和 `exportmap.py` 写的格式一样），跑 `mapx.mjs yard`、`export_light.py`，之后的 `mapfix`、`maplo`、`fit-colliders`、`clip`、重拍 `env.webp` 和别的图一样。天空是 `sky.py`。
4. 枪：`python3 guns.py <枪> 2048 16` 建模并烘焙一把，`python3 guns.py <枪> 0 48 side,top` 只出预览图。一把枪一个函数，零件库在 `gunkit.py`，材质、磨损和烘焙在 `gunfin.py`；4 核同时跑 3 把，每把约 5 分钟。M8 RELIC、M91 VETERAN 的主体取自 Poly Haven 的 `service_pistol`、`bolt_action_rifle_7_62`，脚本从 `src/ph/m/<模型>/` 读它们的 glTF。`node packguns.mjs <枪>` 压缩成 `public/next/gun/<枪>.{hi,lo,tp}.glb`；`lab.html` 控制台的 `icon('枪')` 渲染菜单图标。加新枪还要改：`next/core/weapons.js`（数值）、`next/client/arsenal.js` 的 `LOOK`（瞄准高度、枪口、手的位置）、`strings.js`（说明）、`audio.js`（枪声）、`next/core/bot.js`（敌人用枪表）。`chartex.py`、`char.py` 处理 Rocketbox 的 `Police_Male_02` 角色与动作。
   外观（`next/client/assets.js` 的 `CAST`）由 `cast.py` 处理 Rocketbox 的其他角色，`packcast.mjs` 压缩成 `public/next/cast/`。
   刀单独一个脚本：`python3 knife.py 2048 16`，同样由 `packguns.mjs knife` 压缩；第一人称的动作关键帧在 `client/blade.js`，别人看到的动作由同一套关键帧换算。
   枪模型改了大小、换了模型或增减了枪以后，要重跑 `node next/tools/toss-shapes.mjs`：丢在地上的枪按它算出来的外形碰撞，不重跑会陷进地里或浮起来，`node test/toss.mjs` 会查出来。
5. `map.mjs`（几何与分级贴图）、`geo.mjs`（只更新几何）、`pack.mjs`（角色、手臂、步枪）压缩到 `public/next/`。
6. 楼层：地图脚本里 `deck()` 铺楼板、`flight()` 放楼梯、`guard()` 围栏杆（材质 `rail`：挡人不挡子弹）；`finish(..., spawnY=)` 写明一层地面的最高处，`bakemap.py` 会烘两层探针，`next/core/nav.js` 按“格子加高度”生成多层路网。楼梯每级不超过 0.36 米。
7. `painttex.py <输出目录> <粗体字体.ttf>`：自己画的贴图（各色厚漆、老铜皮、报亭海报）；`mapx.mjs` 的 `SWAP` 表决定哪种材质换成哪套贴图，不影响已烘焙的光照。`exportmap.py` 的 `DRESS` 表按物体名给已烘焙的面换材质。旧厂院只换贴图：`node mapx.mjs yard swap`。`maplo.mjs` 最后生成低档画质用的简模。
8. 声音：`sound.py <素材目录> <输出目录>`（工具函数在 `dsp.py`，五杀连击在 `ace.py`）把 CC0 实录剪成 `public/next/snd/` 的四条长音轨和 `index.json`。素材仓库和授权见 `public/next/LICENSES.txt`。五杀每一下的秒数在 `ace.py` 的 `DEF` 和 `next/client/audio.js` 的 `ACE` 里各写一份，要一起改。 喘息、倒吸气和碎甲的声音另在 `feel.mp3`，由 `feelsnd.py <素材目录> <输出目录>` 生成；重跑 `sound.py` 会重写 `index.json`，之后要再跑一次它。
   刀的声音是另一条音轨：`knifesnd.py <素材目录> public/next/snd`。`sound.py` 会重写整个 `index.json`，重跑它之后要再跑一次 `knifesnd.py`，否则刀没有声音。
   脚步和落地声也是单独一条：`stepsnd.py <素材目录> public/next/snd` 写 `steps.mp3` 和 `steps.json`，每种地面 8 个变体；载入失败时退回 `core` 里的旧脚步。
   丢出去的枪和包落地的声音也是单独一条：`tosssnd.py <素材目录> public/next/snd` 写 `toss.mp3` 和 `toss.json`（枪、手枪、包 × 五种地面）。
   雪山的声音也是单独一条：`snowsnd.py <素材目录> public/next/snd` 写 `snow.mp3` 和 `snow.json`，进雪山才下载。
9. 血：`python3 blood.py <输出目录> [spatter|spray]`（要 numpy、scipy、pillow，约 40 秒）离线算出飞溅、流痕的图集和喷血的连续画面，复制到 `public/next/blood/`。红色通道是厚度，绿色通道是血流到该处的时刻；上色在 `next/client/shading.js` 的 `GORE`。 地上的血泊不用素材，由 `next/client/flow.js` 当场算流动：128×128 的薄层，从伤口流出、绕开身体，结果写进同一张查找表。
10. 弹孔：`python3 holes.py <输出目录>` 算出砖石、灰泥、金属、木头各几种弹孔的高度图，复制到 `public/next/fx/`；坑里的明暗、视差和新茬颜色在 `next/client/fx.js`。
11. 运行时生成、没有素材文件的部分：`client/litter.js` 落叶纸屑，`client/shading.js` 里的墙面雨痕、军装褶皱、窗内陈设。

标题字体只含 `strings.js` 里出现过的字。改了中文文案后重跑 `title-font.py`（用法见文件开头），否则新字会退回系统字体。
