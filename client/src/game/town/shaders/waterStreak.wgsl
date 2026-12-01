/* The light on the water (`waterStreaks.ts`): one quad a streak, thin-instanced and laid on the water toward the eye. The quad's own coordinates ride to the pixel: across it, -1 to 1,
   and along it, 0 at the bright end (where a lamp's mirror image stands) to 1 at the lamp's foot, with its length in metres and a phase that moves the ripples. Where the pixel is
   on the quad says its alpha: the sheet is a column of dashes, each its own width (a hash of its number along the column) and the column wider toward the lamp (the ripples spread it
   more where it is far), fading toward the foot. The two sections are spliced before the lights (the alpha) and before the composition (the colour, which is the lamp's, not a
   lit surface's), cut at the line of dashes below. */
let stX=abs(input.vStreak.x)/(0.2+0.8*clamp(input.vStreak.y,0.0,1.0));
let stS=clamp(input.vStreak.y,0.0,1.0);
let stU=stS*input.vStreak.z*0.9+input.vStreak.w*0.35;
let stI=floor(stU);
let stF=fract(stU);
let stH=fract(sin(stI*12.9898+input.vStreakB.w*7.233)*43758.5453);
let stDash=smoothstep(0.0,0.25,stF)*(1.0-smoothstep(0.5,0.95,stF));
let stAcross=1.0-smoothstep(0.0,0.25+0.75*stH,stX);
let stAlong=smoothstep(0.0,0.05,stS)*pow(1.0-stS,1.1);
alpha=clamp(input.vStreakA.w*stAcross*stDash*stAlong*(0.55+0.9*stH),0.0,0.85);
-----
color=input.vStreakA.xyz;
