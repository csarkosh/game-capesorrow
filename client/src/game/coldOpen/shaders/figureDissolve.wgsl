/* The figure's dissolve, first in the fragment stage and before any texture is read: a pixel whose pattern stands at or over the
   fade is not drawn, so the figure keeps about its fade's share of its pixels; at a fade of 1 it keeps every one. */
if(coldFigureNoise(input.clipPos.xy)>=material.coldFigureFade){discard;}
