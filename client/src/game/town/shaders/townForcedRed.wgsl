/* The windows and shop rooms a scene names lit red (the cold open's, where no red window would be in sight of her first look:
   `game/coldOpen/coldWorld.ts`), spliced after the dark windows into every surface but a sign's (`townMaterial.ts`). Each named place is a
   box in its front's own frame (`townForceA` its origin and along axis, `townForceB` its stations and heights, `townForceC` its way out,
   its depth in, and its kind: 0 none, 1 a window, 2 a room behind a shop's glass; `inForced` tells it on the CPU): a window's surfaces (its
   backing, curtain or blind, never lit or lit with a window's glow) in a window's box glow the film's colour at __FORCED_GLOW__ of its gain, as a lit
   window's middling glow; a room's surfaces (with a unit's hours) in a room's box are lit in the film's colour by the room's own light, as the
   film's rooms do (`shaders/townRoomLight.wgsl`). Off (and not run) in play, where `townWindowLight.w` is 0. */
if(material.townWindowLight.w>0.0&&tsLayer>=0){
let frWin=abs(tsWearV.z-__NEVER_CODE__)<0.5||(tsWearV.z>__NIGHT_FROM__&&tsSurf.w>0.001&&tsSurf.w<=__WINDOW_GLOW_MAX__);
let frRoom=tsWearV.z>0.5&&tsWearV.z<__NIGHT_FROM__;
if(frWin||frRoom){
var frOn=0;
let fd0=input.worldPos.xz-material.townForceA0.xy;let fs0=dot(fd0,material.townForceA0.zw);let fi0=-dot(fd0,material.townForceC0.xy);
if(material.townForceC0.w>0.5&&fs0>=material.townForceB0.x&&fs0<=material.townForceB0.y&&input.worldPos.y>=material.townForceB0.z&&input.worldPos.y<=material.townForceB0.w&&fi0>=__FORCED_OUT__&&fi0<=material.townForceC0.z){if(material.townForceC0.w<1.5&&frWin){frOn=1;}if(material.townForceC0.w>1.5&&frRoom){frOn=2;}}
let fd1=input.worldPos.xz-material.townForceA1.xy;let fs1=dot(fd1,material.townForceA1.zw);let fi1=-dot(fd1,material.townForceC1.xy);
if(material.townForceC1.w>0.5&&fs1>=material.townForceB1.x&&fs1<=material.townForceB1.y&&input.worldPos.y>=material.townForceB1.z&&input.worldPos.y<=material.townForceB1.w&&fi1>=__FORCED_OUT__&&fi1<=material.townForceC1.z){if(material.townForceC1.w<1.5&&frWin){frOn=1;}if(material.townForceC1.w>1.5&&frRoom){frOn=2;}}
let fd2=input.worldPos.xz-material.townForceA2.xy;let fs2=dot(fd2,material.townForceA2.zw);let fi2=-dot(fd2,material.townForceC2.xy);
if(material.townForceC2.w>0.5&&fs2>=material.townForceB2.x&&fs2<=material.townForceB2.y&&input.worldPos.y>=material.townForceB2.z&&input.worldPos.y<=material.townForceB2.w&&fi2>=__FORCED_OUT__&&fi2<=material.townForceC2.z){if(material.townForceC2.w<1.5&&frWin){frOn=1;}if(material.townForceC2.w>1.5&&frRoom){frOn=2;}}
let fd3=input.worldPos.xz-material.townForceA3.xy;let fs3=dot(fd3,material.townForceA3.zw);let fi3=-dot(fd3,material.townForceC3.xy);
if(material.townForceC3.w>0.5&&fs3>=material.townForceB3.x&&fs3<=material.townForceB3.y&&input.worldPos.y>=material.townForceB3.z&&input.worldPos.y<=material.townForceB3.w&&fi3>=__FORCED_OUT__&&fi3<=material.townForceC3.z){if(material.townForceC3.w<1.5&&frWin){frOn=1;}if(material.townForceC3.w>1.5&&frRoom){frOn=2;}}
if(frOn==1){townGlowC=material.townWindowLight.xyz*__FORCED_GLOW__*material.townWindowLight.w;}
if(frOn==2){let frl=dot(tsBase0*tsSurf.w,vec3<f32>(0.2126,0.7152,0.0722));townGlowC=material.townWindowLight.xyz*frl*material.townWindowLight.w;}
}
}
