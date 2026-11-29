/* The film's room light, spliced into the room-hours branch of the hours decode (`townMaterial.ts`, `hoursCodeFor`, not a sign's), after
   the hours have scaled the room's glow (`hsh`). A room seen through its windows (a shop, an office, a flat above) glows its own warm colour
   in play. With the film's window gain on and `townOtherLight.z` above 0, that glow takes the film's red instead, at the room light's own
   brightness: the windows of the rooms then read as the town's lit windows do. Off (and not run) in play, where `townWindowLight.w` is 0. */
if(material.townWindowLight.w>0.0&&material.townOtherLight.z>0.0){let hl=dot(hown,vec3<f32>(0.2126,0.7152,0.0722));townGlowC=mix(townGlowC,material.townWindowLight.xyz*hl*hsh*material.townWindowLight.w,material.townOtherLight.z);}
