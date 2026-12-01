/* The figure's dissolve's pattern (`figureFade.ts`): interleaved gradient noise of the pixel, the engine's own screen-door
   pattern (its trees' distance fade), fixed on the screen so the dissolve does not crawl as the camera moves. 0 to under 1. */
fn coldFigureNoise(p:vec2<f32>)->f32{return fract(52.9829189*fract(0.06711056*p.x+0.00583715*p.y));}
