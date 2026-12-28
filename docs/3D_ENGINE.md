# 3D engine

Everything in the city is generated in code from the records in the database. There are no external models or textures, so an edit in Infrastructure appears in the scene, and nothing depends on a paid asset.

`frontend/src/features/city3d/`

| Folder | Does |
|---|---|
| `scene/` | Canvas, scene composition, terrain, river |
| `buildings/` | Forms per building type, instanced parts, rooftops |
| `materials/` | Shaders for facades, roads, ground and water; shared uniforms |
| `roads/` | Streets, bridges, markings, rail |
| `vehicles/` | Vehicle movement and drawing |
| `vegetation/`, `infrastructure/` | Trees, streetlights, signals, solar panels, wind farm, sensor markers |
| `lighting/` | Sun position for the city's latitude and date, sky, fog, shadows |
| `cameras/`, `interactions/` | Views and flights; picking and the selection frame |
| `layers/` | Heatmap colours and the pollution field |
| `performance/`, `effects/` | Quality levels, frame monitor, post-processing |

`index.jsx` exports `CityView`, which the explorer, dashboard, domain pages and simulations share. It loads the engine on demand, and shows the 2D plan without WebGL 2.

## How it stays fast

- **Instancing.** A building is made of a few basic parts, and each part type is one `InstancedMesh` for the whole city. Trees, lights, vehicles and markers work the same way.
- **Facades in the shader.** Windows, floors, balconies and lit rooms are computed per pixel from each building's data. Heatmap colours change an instance attribute instead of the material.
- **Vehicles** move on the CPU in lanes that respect signals, closures and each other, and are written to one buffer. Their number follows the modelled volume.
- **Detail by setting, not by distance.** There is no distance-based LOD: the whole scene is about 0.16 million triangles, and pixels, not vertices, take the time. Add LOD if detailed imported models come in.
- **Frustum culling** is left to Three.js per mesh. City-wide instanced meshes are nearly always visible.
- The canvas stops while its tab is hidden, geometry and materials are released on unmount, and shadows cover the city only.

| Setting | Pixel ratio | Shadows | Vehicles | Trees | Effects |
|---|---|---|---|---|---|
| Low | 1 | Off | 220 | 30% | No |
| Medium | 1.25 | 2048 | 480 | 60% | No |
| High | 1.5 | 4096 | 900 | All | Bloom, anti-aliasing |
| Ultra | 2 | 4096 | 1,600 | All | Also ambient occlusion |

Automatic starts from the device and steps down after three slow seconds (under 32 frames per second).

## Measured

`node scripts/measure-3d.mjs`, 26 December 2026, 1600 × 900, development build. Each frame waits for the GPU, so this is the full cost.

| Setting | Intel UHD (integrated) | RTX 2050 (laptop) | Draw calls |
|---|---|---|---|
| Low | 9.6 ms | 3.9 ms | 41 |
| Medium | 11.1 ms | 3.8 ms | 50 |
| High | 13.9 ms | 5.2 ms | 61 |
| Ultra | 20.4 ms | 6.2 ms | 66 |

16.7 ms is 60 frames per second. No phone was measured; touch devices start on Low.

The engine and Three.js are about 470 KB compressed, loaded only by pages with a city.

## Interaction

Pointing highlights and clicking selects buildings, roads, intersections and sensors. The city can also be used without a mouse: `W A S D` or the arrow keys move the camera, and search opens any object by name.

Day, sunset and night are moments on the clock, not separate looks, so light, traffic and energy always agree.
