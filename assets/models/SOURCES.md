# 3D Asset Sources and Licenses

The source pages list the models below as CC0/public-domain assets. The project uses the listed GLB files and records their expected sizes and SHA-256 hashes in \`PHASE19_ASSET_MANIFEST.json\`.

| Local file | Source | License | Notes |
| --- | --- | --- | --- |
| \`family_sedan_lod2.glb\` | https://tevy.dev/models/family-sedan/v1/lod2.glb | CC0 1.0 | 5,632 triangles; includes named wheel parts |
| \`family_estate_car_lod2.glb\` | https://tevy.dev/models/estate-car/v1/lod2.glb | CC0 1.0 | 3,560 triangles; estate/SUV-like profile |
| \`rally_car_lod2.glb\` | https://tevy.dev/models/rally-car/v1/lod2.glb | CC0 1.0 | 5,590 triangles; compact hatchback profile |
| \`delivery_van_lod2.glb\` | https://tevy.dev/models/delivery-van/v1/lod2.glb | CC0 1.0 | 3,253 triangles; distinct high-roof van |
| \`city_bus_lod2.glb\` | https://tevy.dev/models/city-bus/v1/lod2.glb | CC0 1.0 | 4,036 triangles; low-floor city bus |
| \`tow_truck_lod2.glb\` | https://tevy.dev/models/tow-truck/v1/lod2.glb | CC0 1.0 | 5,487 triangles; tow/service truck silhouette |
| \`casual_walker_lod2.glb\` | https://tevy.dev/models/casual-walker/v1/lod2.glb | CC0 1.0 | 1,799 triangles; rigged idle, walk, look, and wave animations |
| \`hiker_lod2.glb\` | https://tevy.dev/models/hiker/v1/lod2.glb | CC0 1.0 | 1,800 triangles; second pedestrian appearance with rigged animations |
| \`quadcopter.glb\` | https://files.innerscene.com/library/quadcopter-with-flight-electronics-a25968c1/7bbe389047145edeb575/quadcopter-original.glb | CC0 / public domain | 268 KB quadcopter with four rotors and a camera |

The website build and Windows launcher verify the downloaded GLB files against the byte size and SHA-256 values in the asset manifest.

The pedestrian and vehicle models use LOD2 to limit rendering cost on lower-powered graphics hardware. The Three.js loader uses KTX2 and Meshopt support for the compressed assets.
