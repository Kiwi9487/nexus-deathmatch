# NEXUS · Campo de tiro

Un shooter táctico 3D para navegador, inspirado en la estética de los FPS tácticos modernos. Es un **deathmatch** local contra bots: gana el primero que llega a 40 bajas, o quien vaya primero cuando se acaben los 8 minutos.

![Captura de juego](screenshots/gameplay.png)

> 🎮 **Jugar en línea:** https://kiwi9487.github.io/nexus-deathmatch/

**Autor:** Wenzhe Qiu · IES Miraflores de los Ángeles · 26-27

## Qué incluye

- **Modo deathmatch** contra 3–7 bots (configurable), con marcador, racha y MVP.
- **Campo de tiro** para practicar puntería: blancos cercanos, lejanos y de cabeza, munición infinita.
- **4 armas**: M4A1, Desert Eagle, cuchillo táctico y rifle de francotirador con mira 2,5x.
- **Movimiento táctico**: parada en seco, agacharse, caminar, saltar y puntería con clic derecho.
- **Bots con IA**: patrullan, buscan cobertura, flanquean y tienen tres niveles de dificultad.
- **Audio generado por código** con WebAudio: no hay archivos de sonido externos.
- **Idiomas**: español (por defecto), chino e inglés.

## Requisitos

- [Node.js](https://nodejs.org/) 18 o superior.
- Un navegador moderno (Chrome, Edge o Firefox).

## Cómo ejecutarlo

```bash
npm install
npm run dev
```

Abre `http://localhost:5173/` en el navegador.

Para crear una versión de producción:

```bash
npm run build
npm run preview
```

## Controles

| Tecla | Acción |
| --- | --- |
| `W` `A` `S` `D` | Moverse |
| `Ratón` | Mirar · clic izquierdo disparar · clic derecho apuntar / golpe fuerte |
| `Shift` / `Ctrl` / `Espacio` | Caminar / agacharse / saltar |
| `1` `2` `3` `4` | M4 / Desert Eagle / cuchillo / francotirador |
| `Q` / rueda | Cambiar de arma |
| `R` | Recargar |
| `Tab` | Marcador |
| `M` | Minimapa |
| `Esc` | Pausa |

## Tests

```bash
npm test
```

Los tests usan un navegador Edge sin interfaz para verificar el juego, la puntería, los bots, el campo de tiro y la interfaz.

## Estructura

```
src/
├── main.js        # entrada y bucle principal
├── config.js      # configuración
├── i18n.js        # español / inglés / chino
├── player.js      # movimiento y disparo
├── bots.js        # IA de los bots
├── weapons.js     # modelos de las armas
├── ui.js          # HUD, menú y ajustes
└── world/         # mapa, colisiones y navegación
```

## Licencia

[![License: CC BY-NC-SA 4.0](https://img.shields.io/badge/License-CC_BY--NC--SA_4.0-lightgrey.svg)](https://creativecommons.org/licenses/by-nc-sa/4.0/)

Este proyecto está bajo la licencia **Creative Commons Atribución-NoComercial-CompartirIgual 4.0 Internacional (CC BY-NC-SA 4.0)**.

© 2026 Wenzhe Qiu · IES Miraflores de los Ángeles

El texto completo de la licencia está en el archivo [LICENSE](LICENSE).

---

## English

**NEXUS** is a browser-based 3D tactical shooter inspired by modern tactical FPS games. It's a local deathmatch against bots: first to 40 kills, or whoever is leading after 8 minutes.

Features include a 3–7 bot deathmatch, a training range, four weapons (M4A1, Desert Eagle, knife, sniper), tactical movement, AI bots with pathfinding, procedural WebAudio sound, and three languages (Spanish by default, Chinese, and English).

Run it with `npm install` and `npm run dev`, then open `http://localhost:5173/`.

Licensed under **CC BY-NC-SA 4.0** — see [LICENSE](LICENSE).

## 重做样板（`next/`）

单人样板，页面在 `/next/`，与上面的现有版本互不影响。

- `next/core/`：不依赖浏览器的固定步长（64 Hz）模拟、碰撞、命中判定、AI；同样的指令必然得到同样的结果，留给以后做联机。`npm run test:core` 运行测试。
- `next/client/`：画面、手感、音效、界面。`session.js` 是对局接口，联机时替换它。
- `public/next/`：压缩后的素材，来源与授权见 `public/next/LICENSES.txt`。
- `next/tools/`：素材制作脚本与单文件打包工具。

本地试玩：`npm run dev` 后打开 `http://localhost:5173/next/`，网址后加 `?q=high|medium|low` 可指定画质。
