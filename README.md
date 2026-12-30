<div align="center">

# NEXUS

**Deathmatch táctico 3D con acabado realista, directo en el navegador.**<br>
Gratis, sin instalar nada, en ordenador y móvil.

[![Jugar ahora](screenshots/button-play.svg)](https://kiwi9487.github.io/nexus-deathmatch/)
[![Versión clásica](screenshots/button-classic.svg)](https://kiwi9487.github.io/nexus-deathmatch/classic/)

**Español** · [English](#english) · [中文](#中文)

</div>

![Combate en la Plaza vieja: el jugador dispara el NX-4 junto a los puestos del mercado, con la fuente y la iglesia al fondo](screenshots/hero.jpg)

Tú contra hasta nueve rivales controlados por IA, todos contra todos. Gana quien llegue primero a **30 bajas**, o quien vaya por delante a los **5 minutos**. Vuelves a la partida en unos segundos, y cada baja te devuelve la vida, el blindaje y la munición.

## De la primera versión a hoy

| Primera versión | NEXUS hoy |
| :---: | :---: |
| ![La primera versión: paredes lisas, cajas simples y un rival con pocos detalles](screenshots/compare-classic.jpg) | ![La versión actual: contenedores oxidados, una grúa y un rival de camuflaje](screenshots/compare-new.jpg) |
| 1 mapa · 4 armas · 3 niveles de rival | 3 mapas · 24 armas · 4 niveles de rival |

La primera versión [sigue abierta](https://kiwi9487.github.io/nexus-deathmatch/classic/) para que compruebes la diferencia por ti mismo.

## Mapas

| Puerto de carga | Plaza vieja | Patio de fábrica |
| :---: | :---: | :---: |
| ![Puerto de carga](screenshots/map-harbor.jpg) | ![Plaza vieja](screenshots/map-square.jpg) | ![Patio de fábrica](screenshots/map-yard.jpg) |
| Combate a media distancia entre contenedores, con planta alta y pasarela | Plaza y soportales al atardecer, con planta alta y puente | Pequeño y rápido |
| Hasta 9 rivales | Hasta 9 rivales | Hasta 4 rivales |

## Lo que ofrece

- **24 armas** con daño, cadencia y retroceso propios: fusiles, subfusiles, escopetas, francotiradores, ametralladoras y pistolas. Cámbialas con `B` en plena partida o al caer.
- **Movimiento ágil**: corre, esprinta, deslízate, encadena el deslizamiento con un salto y trepa a contenedores y muros.
- **Precisión que se entrena**: el retroceso sigue un patrón fijo, el primer disparo va donde miras si apuntas quieto y la tecla contraria te frena en seco.
- **Rivales de todos los niveles**, de novatos a expertos, mezclados al azar en cada partida. Te oyen, se cubren, te rodean, suben a la planta alta cuando les conviene y también luchan entre ellos.
- **Acabado realista**: materiales escaneados, luz precalculada, sombras en tiempo real, charcos y agua.
- **Sonido a partir de grabaciones reales**, con efectos de baja que crecen con la racha y un remate especial a la quinta.
- **Ajustes a fondo**: teclas, sensibilidad, mira con código para compartir, imagen, sonido e interfaz.
- **Ordenador y móvil**, con ratón y teclado o controles táctiles.
- **Tres idiomas**: español, inglés y chino.

| | |
| :---: | :---: |
| ![Baja triple con el KV-7 y su emblema de racha](screenshots/kill.jpg) | ![Selección de armas, con el KV-7 en primer plano](screenshots/arsenal.jpg) |
| Racha de tres | Las 24 armas |
| ![Editor de la mira con vista previa en los tres mapas](screenshots/crosshair.jpg) | ![Menú principal con mapa, nivel y número de rivales](screenshots/menu.jpg) |
| Editor de la mira | Menú principal |

<div align="center">
<img src="screenshots/mobile.jpg" width="75%" alt="Partida en un móvil con controles táctiles"><br>
Controles táctiles en el móvil
</div>

## Controles

| Tecla | Acción |
| --- | --- |
| `W` `A` `S` `D` | Moverse |
| Clic izquierdo / derecho | Disparar / apuntar |
| `Shift` | Correr; dos toques seguidos, esprintar |
| `C` | Agacharse; al correr, deslizarse (`Ctrl` también, en pantalla completa) |
| `Espacio` | Saltar; junto a un borde, trepar |
| `Alt` | Caminar sin hacer ruido |
| `1` `2` `3`, `Q` o rueda | Arma principal, pistola, cuchillo. Con el cuchillo: clic izquierdo, tajo; derecho, estocada. Por la espalda, doble daño |
| `B` | Elegir armas |
| `R` | Recargar |
| `Y` | Inspeccionar el arma |
| `Tab` | Marcador |
| `Esc` | Pausa |

Puedes cambiar las teclas en Ajustes, salvo `Esc`. En el móvil, los botones aparecen en pantalla: juega en horizontal y empuja la palanca hasta el fondo para correr.

## Para desarrolladores

Necesitas [Node.js](https://nodejs.org/) 18 o superior y un navegador con WebGL 2.

```bash
npm install
npm run dev
```

- NEXUS: `http://localhost:5173/` (añade `?q=high`, `?q=medium` o `?q=low` para fijar la calidad)
- Versión clásica: `http://localhost:5173/classic/`

| Comando | Qué hace |
| --- | --- |
| `npm run build` | Genera la versión de producción |
| `npm run preview` | Sirve esa versión en local |
| `npm run test:core` | Prueba las reglas, los rivales y los mapas, sin navegador |

```
index.html     # entrada del juego
next/
├── core/      # reglas, colisiones, mapas e IA a 64 Hz, sin depender del navegador
├── client/    # imagen, sonido, controles e interfaz
└── tools/     # creación de los recursos y versión en un solo archivo
public/next/   # modelos, texturas, luz y sonido ya comprimidos
classic/       # entrada de la versión clásica
src/           # código de la versión clásica y piezas que comparten ambas
test/          # pruebas
```

`next/core` es determinista: las mismas órdenes dan siempre el mismo resultado. Está hecho con [three.js](https://threejs.org/) y [Vite](https://vite.dev/).

## Autor y licencia

**Wenzhe Qiu** · IES Miraflores de los Ángeles · 26-27

[![Licencia: CC BY-NC-SA 4.0](https://img.shields.io/badge/Licencia-CC_BY--NC--SA_4.0-lightgrey.svg)](https://creativecommons.org/licenses/by-nc-sa/4.0/)

© 2026 Wenzhe Qiu. El proyecto se publica bajo **Creative Commons Atribución-NoComercial-CompartirIgual 4.0 Internacional**; el texto completo está en [LICENSE](LICENSE).

Los recursos de terceros conservan su propia licencia: entornos de [Poly Haven](https://polyhaven.com) (CC0), personajes y animaciones de [Microsoft Rocketbox](https://github.com/microsoft/Microsoft-Rocketbox) (MIT), grabaciones de sonido CC0 y tipografía [Barlow Condensed](https://github.com/jpt/barlow) (OFL 1.1). La lista completa está en [LICENSES.txt](public/next/LICENSES.txt).

---

## English

**NEXUS is a realistic 3D tactical deathmatch that runs in your browser.** It is free, needs no install, and works on computers and phones.

**[▶ Play now](https://kiwi9487.github.io/nexus-deathmatch/)** · [First version, to compare](https://kiwi9487.github.io/nexus-deathmatch/classic/)

It is a free-for-all against up to nine AI enemies. The first to **30 kills** wins, or whoever leads after **5 minutes**. You are back in the fight within seconds, and every kill refills your health, armour and ammo.

- **3 maps**: Freight Harbor and Old Town Square, both with upper floors and up to 9 enemies, and the small, fast Factory Yard with up to 4.
- **24 weapons**, each with its own damage, fire rate and recoil: rifles, SMGs, shotguns, snipers, machine guns and sidearms. Swap them with `B` mid-match or when you go down.
- **Fluid movement**: run, sprint, slide, jump out of a slide, and climb containers and walls.
- **Aim you can practise**: recoil follows a fixed pattern, the first shot lands where you look when you aim standing still, and tapping the opposite key stops you dead.
- **Enemies of every skill level**, from rookies to pros, mixed at random in each match. They hear you, take cover, flank, head upstairs when it helps them, and fight each other too.
- **A realistic look**: scanned materials, baked light, real-time shadows, puddles and water.
- **Sound built from real recordings**, with kill effects that grow with your streak and a special finish on the fifth.
- **Deep settings**: key bindings, sensitivity, a crosshair you can share as a code, video, audio and interface.
- **Computer and phone**, with mouse and keyboard or touch controls, in Spanish, English and Chinese.

**Controls:** `WASD` move · left / right click fire / aim · `Shift` run, double-tap to sprint · `C` crouch, or slide while running (`Ctrl` also works in full screen) · `Space` jump or climb · `Alt` walk quietly · `1` `2` `3` main weapon, pistol, knife (left click slashes, right click stabs, double damage from behind) · `B` choose weapons · `R` reload · `Y` inspect · `Tab` scoreboard · `Esc` pause

**Run it locally:** `npm install`, then `npm run dev`, and open `http://localhost:5173/`.

Licensed under **CC BY-NC-SA 4.0** (see [LICENSE](LICENSE)). Third-party assets keep their own licences, listed in [LICENSES.txt](public/next/LICENSES.txt).

---

## 中文

**NEXUS 是一款写实风格的 3D 战术死斗射击游戏，打开浏览器就能玩。** 免费，不用安装，电脑和手机都支持。

**[▶ 立即开始](https://kiwi9487.github.io/nexus-deathmatch/)** · [最初版本，用来对比](https://kiwi9487.github.io/nexus-deathmatch/classic/)

你和最多九名 AI 敌人各自为战，先拿到 **30 次击杀**者获胜，满 **5 分钟**则由领先者获胜。阵亡后几秒就能重生，每次击杀都会补满生命、护甲和弹药。

- **3 张地图**：货运港口和老城广场都有二层，最多 9 名敌人；旧厂院小而快，最多 4 名。
- **24 把武器**，伤害、射速和后坐力各不相同，包括步枪、冲锋枪、霰弹枪、狙击枪、机枪和手枪。对局中按 `B` 或阵亡后都能更换。
- **灵活的移动**：奔跑、冲刺、滑铲，滑铲中可以接跳跃，还能攀上集装箱和矮墙。
- **枪法可以练**：后坐力有固定轨迹，站稳开镜时首发精准，按反方向键可以急停。
- **敌人水平各不相同**，每局从菜鸟到高手随机混合。他们会听声辨位、找掩体、绕后，觉得有利时会上楼，也会互相交火。
- **写实的画面**：扫描材质、烘焙光照、实时阴影、积水和水面。
- **音效由真实录音制作**，击杀音效随连杀递进，五杀有专属音效。
- **设置很细**：按键、灵敏度、可用代码分享的准星、画面、声音和界面都能调。
- **电脑和手机都能玩**，支持键鼠和触屏操作，有西班牙语、英语和中文。

**操作：** `WASD` 移动 · 左键射击，右键开镜 · `Shift` 奔跑，连按两下冲刺 · `C` 下蹲，奔跑时滑铲（全屏时也可以用 `Ctrl`） · `空格` 跳跃或攀爬 · `Alt` 静步 · `1` `2` `3` 主武器、手枪、刀 · 拿刀时左键轻击、右键重击，从背后伤害翻倍 · `B` 选择武器 · `R` 换弹 · `Y` 检视武器（手机点弹药数字） · `Tab` 计分板 · `Esc` 暂停

**本地运行：** 先执行 `npm install`，再执行 `npm run dev`，然后打开 `http://localhost:5173/`。

项目采用 **CC BY-NC-SA 4.0** 许可，全文见 [LICENSE](LICENSE)。第三方素材保留各自的许可，详见 [LICENSES.txt](public/next/LICENSES.txt)。
