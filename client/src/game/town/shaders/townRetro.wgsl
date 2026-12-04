/* A retroreflector (`withRetro` in `meshBuilder.ts`: a road's reflectors, its signs' sheeting): spliced into every town surface after the lamps'
   light (`townMaterial.ts`, `RETRO_CODE`). A retroreflector sends the light that falls on it back along the way it came, so it is seen bright
   only by an eye near the lamp's line: the player's lamp, the car's headlights or the torch (`retroP` its lens and the distance its return
   falls by, `retroD` its axis and the cosine of the half angle it reaches to, `retroC` its colour and strength, 0 while it is off). Its return is the
   face's own hue (white or amber) at full brightness, times
   - the share the face carries (`townWear`.y, __RETRO_BASE__ plus __RETRO_SPAN__ times it: 1 for a reflector, less for a sign's sheeting),
   - how square the face is to the lamp (a reflector takes light well off its axis, and none from behind),
   - whether it is in the lamp's cone (eased over the cone's inner part),
   - how near the eye is to the lamp's line, seen from the face (the observation angle, as a power: the chase camera sits a few metres behind the
     headlights, a few degrees off their line at the reach that matters),
   - and its distance: full near, falling as the square of it past `retroP`.w, and gone smoothly by __RETRO_FAR__ m,
   less by day (`townDay`), when the day's own light is on the face. Nothing is read or computed while the lamp is off. */
if(material.retroC.w>0.0&&tsLayer>=0&&tsWearV.y>__RETRO_FROM__){
let rs=clamp((tsWearV.y-__RETRO_BASE__)/__RETRO_SPAN__,0.0,1.0);
let rd=material.retroP.xyz-input.worldPos;let rr=length(rd);let rl=rd/max(rr,0.001);
let rel=normalize(scene.vEyePosition.xyz-input.worldPos);
let rin=smoothstep(0.0,0.45,dot(N,rl));
let rcone=smoothstep(material.retroD.w,mix(material.retroD.w,1.0,0.3),dot(-rl,material.retroD.xyz));
let robs=pow(clamp(dot(rl,rel),0.0,1.0),__RETRO_OBS_POWER__);
let rq=rr/material.retroP.w;
let rfall=(1.0-smoothstep(__RETRO_FAR__*0.7,__RETRO_FAR__,rr))/(1.0+rq*rq);
let rhue=tsBase0/max(max(tsBase0.r,max(tsBase0.g,tsBase0.b)),0.02);
townGlowC=townGlowC+rhue*material.retroC.rgb*(material.retroC.w*rs*rin*rcone*robs*rfall*mix(1.0,__RETRO_DAY__,material.townDay));
}
