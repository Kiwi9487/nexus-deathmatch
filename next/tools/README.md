# 样板的制作工具

玩家用不到这里的任何东西，构建时也不会打包。

- `lab.html`：开发时打开 `http://localhost:5173/next/tools/lab.html?t=high`，在控制台用 `shot(位置, 看向)`、`mk()` / `pose({...})`（敌人）、`mv()` / `vshot({...})`（第一人称）逐帧看效果。
- `lab.html?map=harbor|oldtown|yard` 选地图。控制台执行 `capture([x, y, z])`：在这个位置重拍反射全景，返回 512×256 RGBA 的 base64，存成无损 WebP 覆盖 `public/next/map/<地图>/env.webp`。改了地图或光照后要重拍。
- `standalone.mjs`：`node next/tools/standalone.mjs 输出.html`，打包成双击就能玩的单个 HTML。
- `art/`：素材流水线（Blender 5.3 的 Python 模块 `bpy`，外加 pillow、numpy、pyoidn；Node 侧用 gltf-transform、meshoptimizer、sharp）。脚本里的路径是制作时的 `/home/user/art`，重跑前要改。

流水线顺序：

1. `fetch.py`、`hero2k.py` 从 Poly Haven 下载模型、贴图、天空。
2. 大地图：`map_harbor.py`、`map_oldtown.py` 用 `mapkit.py` 的部件库摆场景，每个脚本就是一张地图；`bakemap.py <地图> 3072 24 <步骤>` 依次跑 `uv`、`probe`、`vc`、`lm:b_ind`、`lm:b_sky`（4 核共约 15 分钟）；`exportmap.py <地图>` 输出 `next/core/maps/<地图>.js`（碰撞、出生点）、天空、探针和光照贴图；`mapx.mjs <地图>` 压缩几何和贴图，贴图放进各地图共用的 `public/next/map/{hi,lo}`；最后 `capture` 重拍反射，再在 `next/core/maps/index.js` 登记。
3. 旧厂院是最早的一张，用的是单独一套脚本：`build_map.py`、`bake.py 2048 48`、`export_map.py`、`export_light.py`、`sky.py`。
4. `guns.py`（用 `gunkit.py` 的零件库，一把枪一个函数）加 `gunfin.py` 建模并烘焙 11 把枪，`rifle.py`、`rifle_bake.py` 是最早的 NX-4，`packguns.mjs` 压缩成 `public/next/gun/<枪>.{hi,lo,tp}.glb`；`lab.html` 控制台的 `icon('枪')` 渲染菜单图标；`chartex.py`、`char.py` 处理 Rocketbox 的 `Police_Male_02` 角色与动作。
5. `map.mjs`（几何与分级贴图）、`geo.mjs`（只更新几何）、`pack.mjs`（角色、手臂、步枪）压缩到 `public/next/`。
