// The night panorama contains catalogued stars in local east/up/south coordinates.
// Moon direction is shared with terrain, eagle and water. The existing night
// panorama stays dark away from the moon and its narrow reflection.
window.lightAcadiaNight = function lightAcadiaNight(T, scene, world) {
  const seen = new Set();
  scene.traverse(object => {
    if (!object.isMesh || object.renderOrder === -1000) return;
    for (const material of Array.isArray(object.material) ? object.material : [object.material]) {
      if (!material?.isShaderMaterial || seen.has(material)) continue;
      seen.add(material);
      if (object.isWater) {
        // Mark the sea for the passes that follow. Swell crests stand above the
        // datum, so height alone reads them as dry ground.
        material.uniforms.alpha.value = 250 / 255;
        material.fragmentShader = material.fragmentShader
          .replace('vec3 skyVeil=vec3(.41,.53,.64);', 'vec3 skyVeil=vec3(.012,.022,.036);')
          .replace('vec3 sunlight=vec3(1.,.77,.47)*spec*daylight*(.27+.71*fresnel);', `
            // The wave normal and view half-vector put the glint under the
            // disk; the daylight survey mask is unrelated to this moon.
            vec3 sunlight=vec3(.064,.085,.125)*spec*(.10+.90*fresnel)*(1. /* direct terrain visibility */);`)
          .replace('gl_FragColor=vec4(radiance,alpha);',`
            // Whitecaps form on separated wave groups as the swell climbs
            // the bank. Wind ripples fragment the reflection farther out.
            vec2 swellUVW=p*.012-away*time*.036;
            vec2 breakUp=texture2D(normalSampler,p*.022+time*vec2(.003,.012)).rg-.5;
            float foamSet=texture2D(foamCells,swellUVW+breakUp*.33).r;
            float curl=sin(.63*bank-1.46*time+3.2*breakUp.x+.64*sin(.078*p.x+.069*p.y));
            float frontLip=smoothstep(.54,.97,curl)*smoothstep(.21,.72,foamSet);
            float breakerShelf=(1.-smoothstep(3.,24.,bank))*(1.-smoothstep(.8,4.8,footprint));
            // Foam is torn lace, not a sheet: two sizes of holes, drifting apart.
            float nightHolesA=texture2D(foamCells,p*.11+away*(.05*time)+breakUp*.35).r;
            float nightHolesB=texture2D(foamCells,p*.037-away*(.021*time)-breakUp*.22).r;
            float nightLace=mix(smoothstep(.36,.78,nightHolesA)*smoothstep(.20,.66,nightHolesB),.16,smoothstep(.7,3.5,footprint));
            float froth=breakerShelf*(.05+frontLip)*(.35+.65*group)*(.12+1.5*nightLace);
            float silver=pow(max(.0,dot(n,h)),150.);
            radiance+=vec3(.085,.10,.125)*silver*(.66+foamSet);
            radiance+=vec3(.0015,.0032,.0052)*(.35+.65*foamSet)*(.43+.57*fetch);
            radiance=mix(radiance,vec3(.052,.060,.070),min(.80,froth));
            // Swell folds toward the distance contours of the bank.
            // Follow the same phase as the wave normals. Leave a longer
            // lacy wake landward of each crest as it runs up the beach.
            float tread=angle+breakUp.y*1.78+.68*sin(.17*p.x+.23*p.y);
            float lip=sin(tread);
            float wash=smoothstep(-.44,.85,lip)*(.45+.55*smoothstep(-.8,.58,cos(tread)));
            float bubbles=texture2D(foamCells,p*.072+away*(.063*time)+breakUp*.21).r;
            float nightShoal=(1.-smoothstep(3.,18.,bank))*(1.-smoothstep(1.4,5.,footprint));
            float patches=smoothstep(.29,.61,.56*bubbles+.24*group+.20*foamSet);
            float nightSwash=nightShoal*(.04+.96*patches)*nightLace;
            vec3 nightFoam=vec3(.050,.058,.068)*(.66+.34*foamSet);
            radiance=mix(radiance,nightFoam,min(.85,nightSwash*(.25+1.1*wash)));
            // Incoming Atlantic sets refract along the banks of Sand Beach.
            // Break only segments of the wave, leaving dark troughs in between.
            vec2 bay=(p-vec2(606.,-931.))/vec2(433.,382.);
            float outerBar=(1.-smoothstep(.62,1.,length(bay)))*
              (1.-smoothstep(18.,86.,bank))*(1.-smoothstep(1.1,4.,footprint));
            float breakerPhase=.18*bank+dot(p,vec2(.042,.112))+.827*time+
              .61*sin(.083*p.x+.046*p.y)+.68*breakUp.y;
            float comb=smoothstep(.84,.995,cos(breakerPhase));
            float spill=smoothstep(-.37,.91,cos(breakerPhase-1.04));
            float activeSet=smoothstep(.22,.62,.42*group+.58*foamSet);
            float surfLine=outerBar*(.21+.79*activeSet)*
              (.67*comb*(.25+1.2*nightLace)+spill*(.02+.14*patches)*nightLace);
            radiance+=outerBar*vec3(.001,.007,.008)*(.5+.5*comb);
            radiance=mix(radiance,vec3(.055,.064,.074),min(.75,surfLine));
            // A narrow restless collar where the swell works against the rock.
            float toeSet=texture2D(foamCells,p*.043+vec2(time*.019,-time*.012)+breakUp*.2).r;
            float toeReach=1.4+3.6*toeSet+1.1*sin(time*1.15+.23*p.x+.31*p.y);
            float toe=(1.-smoothstep(.25*toeReach,toeReach,bank))*(1.-smoothstep(1.2,4.5,footprint));
            radiance*=1.-.35*toe;
            radiance=mix(radiance,vec3(.075,.086,.098),toe*clamp(.12+1.25*nightLace*(.4+.6*toeSet),0.,.9));
            // Silver facets still pick up diffuse green airglow even where
            // the moon itself is screened behind the headland.
            float facets=smoothstep(-.16,.19,dot(slope,vec2(.78,-.63)));
            radiance+=vec3(.001,.004,.006)*facets*(.44+.56*foamSet)*(.45+.55*fetch);
            gl_FragColor=vec4(radiance,alpha);`)
          .replace('vec3 radiance=mix(body*', 'vec3 radiance=mix(body*vec3(.20,.29,.40)*')
          .replace('vec3(.67,.77,.78)*(.53+.47*daylight),clamp(white,0.,.84)', 'vec3(.042,.050,.060)*(.64+.36*daylight),clamp(white*(.2+1.6*smoothstep(.30,.72,.55*lace+.45*bubbles)),0.,.72)');
        continue;
      }
      // These survey surfaces already receive night irradiance. Foliage and
      // understory shaders contain their own baked daylight and need adaptation.
      if (material.uniforms?.terrainLight && material.uniforms?.aerial) continue;
      if (material.userData.acadiaNight) continue;
      if (material.fragmentShader.includes('#include <colorspace_fragment>')) {
        material.fragmentShader = material.fragmentShader.replace('#include <colorspace_fragment>',
          'gl_FragColor.rgb*=vec3(.10,.14,.21);\n#include <colorspace_fragment>');
      }
    }
  });
  world.acadiaLights?.lightWater();
  const sky = scene.children.find(o => o.renderOrder === -1000);
  if (!sky) return;
  const airglow = {value:1};
  sky.material.uniforms.acadiaAirglow = airglow;
  sky.material.uniforms.acadiaMoonDirection = {value:world.sunDirection};
  sky.material.fragmentShader = 'uniform float acadiaAirglow;uniform vec3 acadiaMoonDirection;\n' +
    sky.material.fragmentShader.replace('gl_FragColor=vec4(texture2D(map,uv).rgb,1.);', `
      vec3 stars=texture2D(map,uv).rgb;
      float heightBand=(d.y-.115)/.105;
      float band=exp(-heightBand*heightBand);
      // Chord distance approximates angular distance here without acos.
      // 0.0045 rad is a lunar radius of about 0.26 degrees.
      float moonDistance=length(d-acadiaMoonDirection);
      float edge=min(fwidth(moonDistance),.003);
      float disk=1.-smoothstep(.0045-edge,.0045+max(edge,.0001),moonDistance);
      float glow=exp(-moonDistance*moonDistance/.00072);
      vec3 airglow=acadiaAirglow*vec3(.0024,.010,.0095)*band;
      // Fine marine haze has a much wider, dimmer forward scattering lobe.
      vec3 halo=glow*vec3(.020,.027,.040)+vec3(.016,.025,.041)*exp(-3.65*moonDistance);
      vec3 moonColor=vec3(.84,.88,.94);
      gl_FragColor=vec4(mix(stars*(1.-.22*glow)+airglow+halo,moonColor,disk),1.);
    `);
  world.atmosphericOptics = {phenomenon:'Coastal airglow beneath the Milky Way',
    setEnabled(enabled){airglow.value=enabled?1:0;}};
};
