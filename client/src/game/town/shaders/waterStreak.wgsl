/* The light on the water (`waterStreaks.ts`): one quad a streak, thin-instanced and laid on the water toward the eye. The quad's own coordinates ride to the pixel: across it, -1 to 1, and along it, 0 at the
   eye's end to 1 at the source's foot, with the sheet's length in metres and the sheet's own half width in metres (vStreak: x, y, length, half width, the last taken from the instance's matrix); the
   instance's own numbers ride as vStreakA (the light's colour times its strength, and its alpha) and vStreakB (the phase, the length, the distance from the eye to the eye's end, and the column's half
   angle at the source's foot over the eye: negative for a band, which is as wide as it is in metres, that much, and does not narrow).
   The pixel's place on the sheet says its alpha: a narrow column of the angle the source has from the eye (so as wide on the screen at every distance), 0.35 wider at the eye's end than at the foot (the ripples
   spread a mirror image more where it is near), continuous from the foot to the eye's end and fading at both, broken by ripples (smooth noise in screen-like coordinates, drifting with the phase) and not
   cut into even dashes, with a few glints in it. The two sections are spliced before the lights (the alpha) and before the composition (the colour, which is the source's, not a lit surface's), cut at the line
   of dashes below. */
let stS=clamp(input.vStreak.y,0.0,1.0);
let stD=input.vStreakB.z+input.vStreak.z;
let stR=max(input.vStreakB.z+stS*input.vStreak.z,1.0);
let stBand=step(input.vStreakB.w,-0.001);
let stXw=input.vStreak.x*input.vStreak.w;
let stHalf=max(mix(abs(input.vStreakB.w)*(1.0+0.35*(1.0-stS))*stR,abs(input.vStreakB.w),stBand),0.04);
let stXn=abs(stXw)/stHalf;
let stAcross=mix((1.0-smoothstep(0.0,1.0,stXn))*(0.4+0.6*exp(-stXn*stXn*5.0)),1.0-smoothstep(0.6,1.0,stXn),stBand);
let stNear=smoothstep(input.vStreakB.z,input.vStreakB.z*1.4+1.5,stR);
let stAlong=stNear*mix(1.0,0.4,stS)*(1.0-smoothstep(0.9,1.0,stS));
let stUa=stXw/stR*260.0;
let stVa=420.0/stR;
let stT=input.vStreakB.x*0.35;
let stP=vec2<f32>(stUa+17.0*sin(stT*0.21),stVa+stT);
let stI=floor(stP);
let stF=fract(stP);
let stW=stF*stF*(3.0-2.0*stF);
let stH00=fract(sin(dot(stI,vec2<f32>(12.9898,78.233)))*43758.5453);
let stH10=fract(sin(dot(stI+vec2<f32>(1.0,0.0),vec2<f32>(12.9898,78.233)))*43758.5453);
let stH01=fract(sin(dot(stI+vec2<f32>(0.0,1.0),vec2<f32>(12.9898,78.233)))*43758.5453);
let stH11=fract(sin(dot(stI+vec2<f32>(1.0,1.0),vec2<f32>(12.9898,78.233)))*43758.5453);
let stN1=mix(mix(stH00,stH10,stW.x),mix(stH01,stH11,stW.x),stW.y);
let stQ2=vec2<f32>(stUa*2.3+7.0,stVa*2.1-stT*1.3);
let stI2=floor(stQ2);
let stF2=fract(stQ2);
let stW2=stF2*stF2*(3.0-2.0*stF2);
let stG00=fract(sin(dot(stI2,vec2<f32>(12.9898,78.233)))*43758.5453);
let stG10=fract(sin(dot(stI2+vec2<f32>(1.0,0.0),vec2<f32>(12.9898,78.233)))*43758.5453);
let stG01=fract(sin(dot(stI2+vec2<f32>(0.0,1.0),vec2<f32>(12.9898,78.233)))*43758.5453);
let stG11=fract(sin(dot(stI2+vec2<f32>(1.0,1.0),vec2<f32>(12.9898,78.233)))*43758.5453);
let stN2=mix(mix(stG00,stG10,stW2.x),mix(stG01,stG11,stW2.x),stW2.y);
let stN=stN1*0.62+stN2*0.38;
let stBreak=mix(0.3,1.0,smoothstep(0.3,0.75,stN))+0.35*smoothstep(0.8,0.95,stN2);
alpha=clamp(input.vStreakA.w*stAcross*stAlong*stBreak,0.0,0.9);
-----
color=input.vStreakA.xyz;
