/* The film's window light, spliced into the night branch of the hours decode (`townMaterial.ts`, `hoursCodeFor`), after the night share has scaled the glow.
   A lit window is a night code (this branch) whose glow is above 0 and at most WINDOW_GLOW_MAX (`windowNight.ts`); every lens, porch light and boat light glows more.
   With `townWindowLight.w` at 0 (play) nothing here runs; with a gain above 0 the window's glow colour is `townWindowLight.rgb`, times its own glow and the gain, still by the night share.
   A scene may keep only the windows lit in play whose on-step (`non`, the night code's) is under `townKeep.y` (`ON_STEPS` keeps them all), as `litKept` in
   `windowNight.ts` chooses them, and every one inside the circle `townKeepAt` (its middle x, z and its radius) where the scene is seen from, the on-steps
   kept falling from all __LIT_SPREAD__ of a home's to the scene's over the circle's last __KEEP_TAPER__ m (`keptSteps`): no hard edge, and no ring. A window not
   kept has no glow, and its glass is the dull pane of a window off at the hour (`nlit` 0).
   Every other night glow (a lens, a porch light, a harbour lamp, a boat's cabin) is multiplied by `townOtherLight.x`, 1 unless the film dims it; one put out
   (0, the cold open) shows its dull unlit glass, as by day, not black. */
let isLitWindow=tsSurf.w>0.001&&tsSurf.w<=__WINDOW_GLOW_MAX__;
if(material.townWindowLight.w>0.0){if(isLitWindow){
let kd=length(input.worldPos.xz-material.townKeepAt.xy);let kt=select(material.townKeep.y,mix(__LIT_SPREAD__,material.townKeep.y,smoothstep(material.townKeepAt.z-__KEEP_TAPER__,material.townKeepAt.z,kd)),material.townKeepAt.z>0.0);
if(non<kt){townGlowC=material.townWindowLight.xyz*tsSurf.w*material.townWindowLight.w*nsh;}else{townGlowC=vec3<f32>(0.0);nlit=0.0;}}else{let ko=material.townOtherLight.x;townGlowC=townGlowC*ko;nlit=select(nsh,0.0,ko<=0.0);}}
