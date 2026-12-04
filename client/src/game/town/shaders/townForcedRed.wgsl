/* The windows and shop rooms a scene names lit red (the cold open's, where no red window would be in sight of her first look:
   `game/coldOpen/coldWorld.ts`), spliced after the dark windows into every surface but a sign's (`townMaterial.ts`). Each named place is a
   point and a radius (`townForce0` to `townForce3`, a radius of 0 is none): a window's surfaces (its backing, curtain or blind, never lit or
   lit with a window's glow) or a room's behind a shop's glass (with a unit's hours) inside one glow the film's colour at __FORCED_GLOW__ of its
   gain. Off (and not run) in play, where `townWindowLight.w` is 0. */
if(material.townWindowLight.w>0.0&&tsLayer>=0){
let frWin=abs(tsWearV.z-__NEVER_CODE__)<0.5||(tsWearV.z>__NIGHT_FROM__&&tsSurf.w>0.001&&tsSurf.w<=__WINDOW_GLOW_MAX__);
let frRoom=tsWearV.z>0.5&&tsWearV.z<__NIGHT_FROM__;
if(frWin||frRoom){
let frOn=(material.townForce0.w>0.0&&distance(input.worldPos,material.townForce0.xyz)<material.townForce0.w)||(material.townForce1.w>0.0&&distance(input.worldPos,material.townForce1.xyz)<material.townForce1.w)||(material.townForce2.w>0.0&&distance(input.worldPos,material.townForce2.xyz)<material.townForce2.w)||(material.townForce3.w>0.0&&distance(input.worldPos,material.townForce3.xyz)<material.townForce3.w);
if(frOn){townGlowC=material.townWindowLight.xyz*__FORCED_GLOW__*material.townWindowLight.w;}
}
}
