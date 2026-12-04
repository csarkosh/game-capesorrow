/* A house washed whole in a light of its own (the cold open's home: `game/coldOpen/coldLight.ts`), spliced after the window decodes into every
   surface but a sign's (`townMaterial.ts`, `townSurfaceCode`). Off (and not run) while `townWashC.w` is 0, which is play and the title film.
   The house is a box on the plan's own axes: `townWashA` its middle (x, z) and its along axis (a unit vector); `townWashB` its half extents
   along and across, and the heights it runs between. Inside it everything is lit. A window (its backing, curtain or blind: a night code,
   never lit or lit with a window's glow) glows the wash's colour whole at `townWashD.x`, in place of the film's red; anything else is lit by
   the wash's colour at `townWashC.w`, its own colour raised to a floor (a dark roof still reads as lit), and a little less toward the top, as a
   light from below falls off. Out to __WASH_FADE__ m past the box only the ground catches the spill, falling away softly (a surface facing up, no
   more than __WASH_GROUND__ m over the box's foot): a neighbour's wall, window or roof is never washed. */
if(material.townWashC.w>0.0&&tsLayer>=0){
let hwd=input.worldPos.xz-material.townWashA.xy;
let hwo=max(abs(dot(hwd,material.townWashA.zw))-material.townWashB.x,abs(dot(hwd,vec2<f32>(-material.townWashA.w,material.townWashA.z)))-material.townWashB.y);
if(hwo<__WASH_FADE__&&input.worldPos.y>material.townWashB.z&&input.worldPos.y<material.townWashB.w){
let hwIn=hwo<=0.0;
let hww=1.0-smoothstep(0.0,__WASH_FADE__,hwo);
let hwy=clamp((input.worldPos.y-material.townWashB.z)/max(material.townWashB.w-material.townWashB.z,0.001),0.0,1.0);
if(hwIn&&(abs(tsWearV.z-__NEVER_CODE__)<0.5||(tsWearV.z>__NIGHT_FROM__&&tsSurf.w>0.001&&tsSurf.w<=__WINDOW_GLOW_MAX__))){townGlowC=material.townWashC.xyz*material.townWashD.x;}
else if(hwIn||(N.y>0.9&&input.worldPos.y<material.townWashB.z+__WASH_GROUND__)){townGlowC=townGlowC+(__WASH_FLOOR__+__WASH_REST__*tsBase0)*material.townWashC.xyz*material.townWashC.w*hww*mix(1.0,__WASH_TOP__,hwy);}
}
}
