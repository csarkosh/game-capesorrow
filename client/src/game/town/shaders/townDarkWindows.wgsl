/* The film's dark windows, spliced after the glow decode of every surface but a sign's (`townMaterial.ts`). A window that is never lit in
   play (the windows above shops and offices, and the homes' unlit ones: the backing behind the glass carries `NEVER_CODE`) is lit in the
   film's colour, a share `townOtherLight.w` of them, chosen by a hash of the 2 m by 3 m cell of the wall it stands in, so the lit ones are
   a scatter and not the whole grid. Off (and not run) in play, where `townWindowLight.w` is 0; and at a share of 0. */
if(material.townWindowLight.w>0.0&&material.townOtherLight.w>0.0&&tsLayer>=0&&abs(tsWearV.z-__NEVER_CODE__)<0.5){
let dwc=floor(input.worldPos/vec3<f32>(2.0,3.0,2.0));
let dwh=fract(sin(dot(dwc,vec3<f32>(12.9898,78.233,37.719)))*43758.5453);
if(dwh<material.townOtherLight.w){townGlowC=material.townWindowLight.xyz*(0.35+0.4*fract(dwh*7.31))*material.townWindowLight.w;}
}
