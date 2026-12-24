<div align="center">

# NEXUS

**Deathmatch táctico 3D con acabado realista, directo en el navegador.**<br>
Gratis, sin instalar nada, en ordenador y móvil.

[![Jugar ahora](https://img.shields.io/badge/▶_JUGAR_AHORA-ff7a33?style=for-the-badge)](https://kiwi9487.github.io/nexus-deathmatch/next/)
[![Versión clásica](https://img.shields.io/badge/Versión_clásica-3a3632?style=for-the-badge)](https://kiwi9487.github.io/nexus-deathmatch/)

**Español** · [English](#english) · [中文](#中文)

</div>

![Combate en el patio de NEXUS: el jugador dispara el NX-4 mientras tres rivales se mueven entre barreras y arcos de ladrillo](screenshots/hero.jpg)

Tú contra hasta tres rivales controlados por IA, todos contra todos. Gana quien llegue primero a **40 bajas**, o quien vaya por delante a los **8 minutos**. Reapareces en segundo y medio y cada baja te devuelve la vida, el blindaje y la munición.

> La nueva versión está en desarrollo y se actualiza a menudo.

## Lo que ofrece

- **12 armas** con daño, cadencia y retroceso propios: fusiles, subfusil, escopetas, francotiradores, ametralladora y pistolas. Pulsa `B` para cambiarlas en plena partida.
- **Precisión que se entrena**: el retroceso sigue un patrón fijo, el primer disparo va donde miras si apuntas quieto y la tecla contraria te frena en seco.
- **Rivales con cuatro niveles**, de Fácil a Élite. Te oyen, se cubren, te rodean y también luchan entre ellos.
- **Un patio realista**, con materiales escaneados, luz precalculada y sombras en tiempo real, incluida la tuya.
- **Sonido generado por código**, distinto para cada arma, con un efecto de baja que sube de tono con la racha.
- **Ordenador y móvil**: ratón y teclado o controles táctiles, con calidad gráfica automática.
- **Tres idiomas**: español, inglés y chino.

## Capturas

| | |
| :---: | :---: |
| ![Baja triple con el KV-7 y su emblema de racha](screenshots/kill.jpg) | ![Vista por la mira del LONGFALL](screenshots/scope.jpg) |
| Racha de tres con el KV-7 | Mira del LONGFALL |
| ![Pantalla de selección con las 12 armas](screenshots/arsenal.jpg) | ![Menú principal](screenshots/menu.jpg) |
| Las 12 armas | Menú principal |

<div align="center">
<img src="screenshots/mobile.jpg" width="75%" alt="Partida en un móvil con controles táctiles"><br>
Controles táctiles en el móvil
</div>

## Controles

| Tecla | Acción |
| --- | --- |
| `W` `A` `S` `D` | Moverse |
| Clic izquierdo / derecho | Disparar / apuntar |
| `Shift` | Caminar sin hacer ruido |
| `Ctrl` o `C` | Agacharse |
| `Espacio` | Saltar |
| `1` `2`, `Q` o rueda | Cambiar de arma |
| `B` | Elegir armas |
| `R` | Recargar |
| `Y` | Inspeccionar el arma |
| `Tab` | Marcador |
| `Esc` | Pausa |

En el móvil, los botones aparecen en pantalla. Juega en horizontal.

## Versión clásica

La primera versión de NEXUS [sigue disponible](https://kiwi9487.github.io/nexus-deathmatch/): deathmatch contra 3–7 bots, campo de tiro y 4 armas.

<details>
<summary>Ver capturas de la versión clásica</summary>

![Menú de la versión clásica](screenshots/classic-menu.png)
![Partida en la versión clásica](screenshots/classic-gameplay.png)

</details>

## Para desarrolladores

Necesitas [Node.js](https://nodejs.org/) 18 o superior y un navegador con WebGL 2.

```bash
npm install
npm run dev
```

- Nueva versión: `http://localhost:5173/next/` (añade `?q=high`, `?q=medium` o `?q=low` para fijar la calidad)
- Versión clásica: `http://localhost:5173/`

| Comando | Qué hace |
| --- | --- |
| `npm run build` | Genera la versión de producción de ambas |
| `npm run preview` | Sirve esa versión en local |
| `npm run test:core` | Prueba las reglas de la nueva versión, sin navegador |

```
next/
├── core/      # reglas, colisiones e IA a 64 Hz, sin depender del navegador
├── client/    # imagen, sonido, controles e interfaz
└── tools/     # creación de los recursos y versión en un solo archivo
public/next/   # modelos, texturas y luz ya comprimidos
src/           # versión clásica
test/          # pruebas
```

`next/core` es determinista: las mismas órdenes dan siempre el mismo resultado. Está hecho con [three.js](https://threejs.org/) y [Vite](https://vite.dev/).

## Autor y licencia

**Wenzhe Qiu** · IES Miraflores de los Ángeles · 26-27

[![Licencia: CC BY-NC-SA 4.0](https://img.shields.io/badge/Licencia-CC_BY--NC--SA_4.0-lightgrey.svg)](https://creativecommons.org/licenses/by-nc-sa/4.0/)

© 2026 Wenzhe Qiu. El proyecto se publica bajo **Creative Commons Atribución-NoComercial-CompartirIgual 4.0 Internacional**; el texto completo está en [LICENSE](LICENSE).

Los recursos de terceros conservan su propia licencia: entornos de [Poly Haven](https://polyhaven.com) (CC0), personaje y animaciones de [Microsoft Rocketbox](https://github.com/microsoft/Microsoft-Rocketbox) (MIT) y tipografía [Barlow Condensed](https://github.com/jpt/barlow) (OFL 1.1). Detalles en [LICENSES.txt](public/next/LICENSES.txt).

---

## English

**NEXUS is a realistic 3D tactical deathmatch that runs in your browser.** It is free, needs no install, and works on computers and phones.

**[▶ Play now](https://kiwi9487.github.io/nexus-deathmatch/next/)** · [Classic version](https://kiwi9487.github.io/nexus-deathmatch/)

It is a free-for-all against up to three AI enemies. The first to **40 kills** wins, or whoever leads after **8 minutes**. You respawn in a second and a half, and every kill refills your health, armour and ammo. The new version is in development and is updated often.

- **12 weapons**, each with its own damage, fire rate and recoil: rifles, an SMG, shotguns, snipers, a machine gun and sidearms. Press `B` to swap mid-match.
- **Aim you can practise**: recoil follows a fixed pattern, the first shot lands where you look when you aim standing still, and tapping the opposite key stops you dead.
- **Four enemy skill levels**, from Easy to Elite. Enemies hear you, take cover, flank, and fight each other too.
- **A realistic courtyard** with scanned materials, baked light and real-time shadows, including your own.
- **Sound generated in code**, different for every weapon, with a kill sound that rises in pitch as your streak grows.
- **Computer and phone**: mouse and keyboard or touch controls, with automatic graphics quality.
- **Three languages**: Spanish, English and Chinese.

**Controls:** `WASD` move · left / right click fire / aim · `Shift` walk quietly · `Ctrl` or `C` crouch · `Space` jump · `1` `2` switch weapon · `B` choose weapons · `R` reload · `Y` inspect · `Tab` scoreboard · `Esc` pause

**Run it locally:** `npm install`, then `npm run dev`, and open `http://localhost:5173/next/`.

Licensed under **CC BY-NC-SA 4.0** (see [LICENSE](LICENSE)). Third-party assets keep their own licences, listed in [LICENSES.txt](public/next/LICENSES.txt).

---

## 中文

**NEXUS 是一款写实风格的 3D 战术死斗射击游戏，打开浏览器就能玩。** 免费，不用安装，电脑和手机都支持。

**[▶ 立即开始](https://kiwi9487.github.io/nexus-deathmatch/next/)** · [原版](https://kiwi9487.github.io/nexus-deathmatch/)

你和最多三名 AI 敌人各自为战，先拿到 **40 次击杀**者获胜，满 **8 分钟**则由领先者获胜。阵亡后 1.5 秒重生，每次击杀都会补满生命、护甲和弹药。新版仍在开发中，会经常更新。

- **12 把武器**，伤害、射速和后坐力各不相同，包括步枪、冲锋枪、霰弹枪、狙击枪、机枪和手枪。对局中按 `B` 随时更换。
- **枪法可以练**：后坐力有固定轨迹，站稳开镜时首发精准，按反方向键可以急停。
- **敌人分四档水平**，从入门到顶尖。他们会听声辨位、找掩体、绕后，也会互相交火。
- **写实的庭院地图**，使用扫描材质、烘焙光照和实时阴影，你自己也有影子。
- **音效全部由代码生成**，每把枪的声音都不同，击杀音会随连杀升高。
- **电脑和手机都能玩**，支持键鼠和触屏操作，画质自动调整。
- **三种语言**：西班牙语、英语和中文。

**操作：** `WASD` 移动 · 左键射击，右键开镜 · `Shift` 静步 · `Ctrl` 或 `C` 下蹲 · `空格` 跳跃 · `1` `2` 换枪 · `B` 选择武器 · `R` 换弹 · `Y` 检视 · `Tab` 计分板 · `Esc` 暂停

**本地运行：** 先执行 `npm install`，再执行 `npm run dev`，然后打开 `http://localhost:5173/next/`。

项目采用 **CC BY-NC-SA 4.0** 许可，全文见 [LICENSE](LICENSE)。第三方素材保留各自的许可，详见 [LICENSES.txt](public/next/LICENSES.txt)。
