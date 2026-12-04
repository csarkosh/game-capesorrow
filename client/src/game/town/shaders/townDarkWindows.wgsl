/* The film's dark windows, spliced after the glow decode of every surface but a sign's (`townMaterial.ts`). A window that is never lit in
   play (the windows above shops and offices, and the homes' unlit ones: the backing behind the glass carries `NEVER_CODE`) is lit in the
   film's colour, a share `townOtherLight.w` of them, each window whole: chosen by a hash of the window's own tint (its curtain's, its blind's
   or its dark backing's colour, picked per window) and the 40 m stretch of wall it stands in. A cell of the wall alone split windows that
   stood across its edges into lit and dark parts; the tint is the same over the whole of a window, and a 40 m edge crosses one rarely.
   Inside the circle a scene keeps whole (`townKeepAt`: its middle x, z, its radius, and the share there) the share is the circle's, falling
   to `townOtherLight.w` over its last __KEEP_TAPER__ m; past it, and with no circle (the title film), `townOtherLight.w`. Off (and not run) in play, where `townWindowLight.w` is 0; and at a share of 0. */
if(material.townWindowLight.w>0.0&&material.townOtherLight.w>0.0&&tsLayer>=0&&abs(tsWearV.z-__NEVER_CODE__)<0.5){
let dwc=floor(input.worldPos/vec3<f32>(40.0,1.0e6,40.0))+floor(input.__TINT__.rgb*vec3<f32>(251.0,163.0,97.0));
let dwh=fract(sin(dot(dwc,vec3<f32>(12.9898,78.233,37.719)))*43758.5453);
let dsh=select(material.townOtherLight.w,mix(material.townKeepAt.w,material.townOtherLight.w,smoothstep(material.townKeepAt.z-__KEEP_TAPER__,material.townKeepAt.z,length(input.worldPos.xz-material.townKeepAt.xy))),material.townKeepAt.z>0.0);
if(dwh<dsh){townGlowC=material.townWindowLight.xyz*(0.35+0.4*fract(dwh*7.31))*material.townWindowLight.w;}
}
