/* The film's window light, spliced into the night branch of the hours decode (`townMaterial.ts`, `hoursCodeFor`), after the night share has scaled the glow.
   A lit window is a night code (this branch) whose glow is above 0 and at most WINDOW_GLOW_MAX (`windowNight.ts`); every lens, porch light and boat light glows more.
   With `townWindowLight.w` at 0 (play) nothing here runs; with a gain above 0 the window's glow colour is `townWindowLight.rgb`, times its own glow and the gain, still by the night share.
   A scene may keep only one in `townKeep.y` of the windows lit in play (1 keeps them all): those whose on-step (`non`, the night code's) is a whole multiple of it, as
   `litEveryKeeps` in `windowNight.ts` chooses them. A window not kept has no glow, and its glass is the dull pane of a window off at the hour (`nlit` 0).
   Every other night glow (a lens, a porch light, a harbour lamp, a boat's cabin) is multiplied by `townOtherLight.x`, 1 unless the film dims it; one put out
   (0, the cold open) shows its dull unlit glass, as by day, not black. */
let isLitWindow=tsSurf.w>0.001&&tsSurf.w<=__WINDOW_GLOW_MAX__;
if(material.townWindowLight.w>0.0){if(isLitWindow){if(non-material.townKeep.y*floor(non/material.townKeep.y)<0.5){townGlowC=material.townWindowLight.xyz*tsSurf.w*material.townWindowLight.w*nsh;}else{townGlowC=vec3<f32>(0.0);nlit=0.0;}}else{let ko=material.townOtherLight.x;townGlowC=townGlowC*ko;nlit=select(nsh,0.0,ko<=0.0);}}
