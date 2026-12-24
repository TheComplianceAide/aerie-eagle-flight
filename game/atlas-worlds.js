/* Water surface derived from three.js Water, MIT licensed. */
window.makeAtlasWorld = function makeAtlasWorld(THREE, scene, region) {
const shoreOptics=`
    uniform sampler2D localBank;
    uniform vec2 bankOrigin;
    uniform float bankSpan;
    vec4 coastDistance(vec2 p){
      vec2 uv=(p-bankOrigin)/bankSpan;
      float center=max(abs(uv.x-.5),abs(uv.y-.5));
      if(center>=.5)return vec4(32.,0.,0.,0.);
      vec3 field=texture2D(localBank,uv).rgb;
      // Interpolate offset vectors across the edge before taking the length.
      // Unsigned texels alone flatten the last metre on both sides of the shore.
      float d=32.*field.r;
      vec2 delta=(field.gb*255.-128.)*(32./127.);
      d=mix(max(length(delta),d-1.1),d,smoothstep(29.,31.9,d));
      return vec4(d,1.-smoothstep(.33,.49,center),delta*inversesqrt(max(.008,dot(delta,delta))));
    }
    float shoreBankGrain(vec2 p){
      vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);
      vec4 h=fract(vec4(dot(i,vec2(.1031,.1137)),dot(i+vec2(1.,0.),vec2(.1031,.1137)),
                        dot(i+vec2(0.,1.),vec2(.1031,.1137)),dot(i+1.,vec2(.1031,.1137))));
      h=fract(h*(h+33.33)*(h+19.19));
      return mix(mix(h.x,h.y,f.x),mix(h.z,h.w,f.x),f.y);
    }
    // Crests advance toward decreasing bank distance. Their wavelength
    // contracts on the shoal. Multiple packets reach each stretch at different times.
    float shoreGroup(vec2 p,float t){
      return .5+.5*sin(dot(p,vec2(.035,.013))-t*.19)*sin(dot(p,vec2(-.019,.029))+t*.27);
    }
    float shoreClock(vec2 p,float t,float exposure){
      float rate=mix(3.45,1.70,exposure);
      return t*rate+1.15*sin(dot(p,vec2(.063,.018))+.12*t)+.74*sin(dot(p,vec2(-.026,.049)));
    }`;

const {
	Color,
	FrontSide,
	Matrix4,
	Mesh,
	PerspectiveCamera,
	Plane,
	ShaderMaterial,
	UniformsLib,
	UniformsUtils,
	Vector3,
	Vector4,
	WebGLRenderTarget
} = THREE;

/**
 * Work based on :
 * https://github.com/Slayvin: Flat mirror for three.js
 * https://home.adelphi.edu/~stemkoski/ : An implementation of water shader based on the flat mirror
 * http://29a.ch/ && http://29a.ch/slides/2012/webglwater/ : Water shader explanations in WebGL
 */

class Water extends Mesh {

	constructor( geometry, options = {} ) {

		super( geometry );

		this.isWater = true;

		const scope = this;

		const textureWidth = Math.round( ( options.textureWidth !== undefined ? options.textureWidth : 512 ) * ( window.aerieReflectionScale || 1 ) );
		const textureHeight = Math.round( ( options.textureHeight !== undefined ? options.textureHeight : 512 ) * ( window.aerieReflectionScale || 1 ) );

		const clipBias = options.clipBias !== undefined ? options.clipBias : 0.0;
		const alpha = options.alpha !== undefined ? options.alpha : 1.0;
		const time = options.time !== undefined ? options.time : 0.0;
		const normalSampler = options.waterNormals !== undefined ? options.waterNormals : null;
		const sunDirection = options.sunDirection !== undefined ? options.sunDirection : new Vector3( 0.70707, 0.70707, 0.0 );
		const sunColor = new Color( options.sunColor !== undefined ? options.sunColor : 0xffffff );
		const waterColor = new Color( options.waterColor !== undefined ? options.waterColor : 0x7F7F7F );
		const eye = options.eye !== undefined ? options.eye : new Vector3( 0, 0, 0 );
		const distortionScale = options.distortionScale !== undefined ? options.distortionScale : 20.0;
		const side = options.side !== undefined ? options.side : FrontSide;
		const fog = options.fog !== undefined ? options.fog : false;

		//

		const mirrorPlane = new Plane();
		const normal = new Vector3();
		const mirrorWorldPosition = new Vector3();
		const cameraWorldPosition = new Vector3();
		const rotationMatrix = new Matrix4();
		const lookAtPosition = new Vector3( 0, 0, - 1 );
		const clipPlane = new Vector4();

		const view = new Vector3();
		const target = new Vector3();
		const q = new Vector4();

		const textureMatrix = new Matrix4();

		const mirrorCamera = new PerspectiveCamera();
    mirrorCamera.userData.lakeReflection=true;

		const renderTarget = new WebGLRenderTarget(textureWidth, textureHeight, {
      type: THREE.HalfFloatType, minFilter: THREE.LinearMipmapLinearFilter
    });
    renderTarget.texture.generateMipmaps = true;

		const mirrorShader = {

			name: 'MirrorShader',

			uniforms: UniformsUtils.merge( [
				UniformsLib[ 'fog' ],
				UniformsLib[ 'lights' ],
				{
					'normalSampler': { value: null },
					'mirrorSampler': { value: null },
					'alpha': { value: 1.0 },
					'time': { value: 0.0 },
					'size': { value: 1.0 },
					'distortionScale': { value: 20.0 },
					'textureMatrix': { value: new Matrix4() },
					'sunColor': { value: new Color( 0x7F7F7F ) },
					'sunDirection': { value: new Vector3( 0.70707, 0.70707, 0 ) },
					'eye': { value: new Vector3() },
					'waterColor': { value: new Color( 0x555555 ) }
				}
			] ),

			vertexShader: /* glsl */`
				uniform mat4 textureMatrix;
				uniform float time;

				varying vec4 mirrorCoord;
				varying vec4 worldPosition;

				#include <common>
				#include <fog_pars_vertex>
				#include <shadowmap_pars_vertex>
				#include <logdepthbuf_pars_vertex>

				void main() {
					mirrorCoord = modelMatrix * vec4( position, 1.0 );
					worldPosition = mirrorCoord.xyzw;
					mirrorCoord = textureMatrix * mirrorCoord;
					vec4 mvPosition =  modelViewMatrix * vec4( position, 1.0 );
					gl_Position = projectionMatrix * mvPosition;

				#include <beginnormal_vertex>
				#include <defaultnormal_vertex>
				#include <logdepthbuf_vertex>
				#include <fog_vertex>
				#include <shadowmap_vertex>
			}`,

			fragmentShader: /* glsl */`
				uniform sampler2D mirrorSampler;
				uniform float alpha;
				uniform float time;
				uniform float size;
				uniform float distortionScale;
				uniform sampler2D normalSampler;
				uniform vec3 sunColor;
				uniform vec3 sunDirection;
				uniform vec3 eye;
				uniform vec3 waterColor;

				varying vec4 mirrorCoord;
				varying vec4 worldPosition;

				uniform sampler2D shoreField, pebbles, terrainLight;
        uniform float shoreTexel;
        uniform float basinSpan, oceanSurf, seaState, rockyBed, shoreExposure, lakeGlancingFilter;
        uniform sampler2D bedRelief,bedSand,foamCells;
        ${shoreOptics}
        // Crossing wind swells and travelling capillary waves in metres. Dampen
        // wavelengths that are smaller than the current pixel footprint.
        vec2 slopes(vec2 p,float t,float footprint,float fetch,out float wind){
          vec2 windDir=vec2(.937,.35);
          vec2 q=vec2(dot(p,windDir),dot(p,vec2(-windDir.y,windDir.x)));
          wind=.53+.22*sin(q.x*.0037-q.y*.009+t*.035)+.15*sin(q.y*.030+q.x*.0013+t*.071);
          float energy=(.24+.76*fetch)*(.51+.73*wind)*seaState;
          // Break up long wave fronts into wind patches. On enclosed lakes an
          // infinite periodic swell reads as ruled stripes across the landscape.
          vec2 windPatch=texture2D(normalSampler,p*.0017+vec2(.006*t,-.002*t)).rg-.5;
          vec2 bend=q+windPatch*11.;
          vec2 run=texture2D(normalSampler,bend*vec2(.036,.072)+vec2(-t*.033,t*.009)).rg-.5;
          vec2 cap=texture2D(normalSampler,q.yx*vec2(.23,.14)+vec2(t*.025,-t*.094)).gr-.5;
          vec2 crosswind=vec2(.70*q.x+.72*q.y,-.72*q.x+.70*q.y);
          vec2 swell=texture2D(normalSampler,crosswind*.009+windPatch*.32+vec2(t*.008,-t*.002)).gr-.5;
          vec2 seaWave=vec2(sin(q.x*.21+8.*windPatch.x-t*.83),cos(crosswind.y*.37+9.*windPatch.y+t*.98));
          vec2 slope=.58*run+.24*swell+.34*cap/(1.+footprint*.90);
          slope+=smoothstep(1.,1.9,seaState)*seaWave*.012/(1.+footprint*.18);
          return energy*(windDir*slope.x+vec2(-windDir.y,windDir.x)*slope.y);
        }
        #include <common>
				#include <packing>
				#include <bsdfs>
				#include <fog_pars_fragment>
				#include <logdepthbuf_pars_fragment>
				#include <lights_pars_begin>
				#include <shadowmap_pars_fragment>
				#include <shadowmask_pars_fragment>

				void main() {

					#include <logdepthbuf_fragment>
					vec2 p=worldPosition.xz;
        vec2 basin=vec2(p.x,-p.y)/basinSpan+.5;
        float interior=1.-smoothstep(.48,.5,max(abs(basin.x-.5),abs(basin.y-.5)));
        vec3 shore=texture2D(shoreField,basin).rgb;
        float bank=mix(450.,450.*shore.r*shore.r,interior);
        float fetch=mix(1.,shore.g,interior);
        float daylight=mix(1.,texture2D(terrainLight,basin).r,interior);
        vec3 v=normalize(eye-worldPosition.xyz);
        vec4 local=coastDistance(p);
        // Beyond the precision field, retain the windward fetch and distance
        // encoded in the regional survey, including the Weirs and Alton tiles.
        float localWeight=local.y*(1.-smoothstep(25.,32.,local.x));
        bank=mix(bank,local.x,localWeight);
        // Stored offsets give a stable shoreline normal even at a grazing camera
        // angle. Differentiating a quantized distance per pixel aliases its facets.
        vec2 away=vec2(0.);
        if(localWeight<.999 && bank<55.){
          vec2 stepUV=vec2(shoreTexel,0.);
          away=vec2(texture2D(shoreField,basin+stepUV).r-texture2D(shoreField,basin-stepUV).r,
                    texture2D(shoreField,basin-stepUV.yx).r-texture2D(shoreField,basin+stepUV.yx).r);
          away*=inversesqrt(max(.000001,dot(away,away)));
        }
        away=mix(away,local.zw,localWeight);
        float coast=shoreExposure,group=shoreGroup(p,time);
        float k=mix(2.38,.31,coast),zone=mix(4.5,21.,coast);
        float phase=shoreClock(p,time,coast)+mix(1.25,2.9,coast)*(1.-exp(-bank/zone));
        float angle=k*bank+phase;
        float footprint=max(length(dFdx(p)),length(dFdy(p))),wind;
        vec2 slope=slopes(p,time,footprint,fetch,wind);
        float shoaling=(1.-smoothstep(zone*.65,zone*2.,bank))*
                      (1.-smoothstep(.38/k,1.7/k,footprint));
        float incident=mix(.044,.155,coast)*(.49+.76*group)*(.68+.32*fetch);
        slope+=away*(cos(angle)+.46*cos(2.*angle-.78))*incident*shoaling;
        vec3 n=normalize(vec3(slope.x,1.,slope.y));
        float cosV=clamp(dot(v,n),0.,1.);
        float fresnel=.0204+.9796*pow(1.-cosV,5.);
        float viewDistance=length(eye-worldPosition.xyz);
        vec2 mirrorUV=mirrorCoord.xy/mirrorCoord.w;
        // Project the perturbed world normal into camera axes so reflected shorelines
        // break along the wind direction even as the eagle banks.
        vec2 screenSlope=(mat3(viewMatrix)*vec3(slope.x,0.,slope.y)).xy;
        screenSlope.y+=dot(slope,v.xz)*.62;
        vec2 jitter=screenSlope*(.19+.13*(1.-cosV));
        float roughLod=-.85+fetch*.44+clamp(footprint*.022,0.,.95);
        // A distant ridge departure compresses many reflected tree edges into
        // a pixel at grazing angles. Filter those edges without softening
        // the close reflections or reducing the natural motion of the waves.
        float glancing=lakeGlancingFilter*(1.-smoothstep(.10,.38,cosV))*smoothstep(.65,3.5,footprint);
        vec3 reflectLight=texture2D(mirrorSampler,clamp(mirrorUV+jitter*(1.-.25*glancing),.002,.998),roughLod+.90*glancing).rgb;
        float waterDepth=.06+bank*mix(.14,.27,shoreExposure);
        float shallow=exp(-.47*waterDepth);
        vec3 deep=waterColor*(.40+.30*daylight+.09*wind);
        vec3 shoal=vec3(.040,.115,.097)*(.62+.38*daylight);
        vec3 gravel=shoal,resolvedBed=shoal;
        float fine=0.;
        if(viewDistance<330. && bank<65.){
          vec3 transmitted=refract(-v,n,.75019);
          float path=waterDepth/max(.29,-transmitted.y);
          vec2 bedPoint=p+transmitted.xz*min(path,5.);
          vec2 uv=bedPoint*.48,rot=vec2(.8*uv.x+.6*uv.y,-.6*uv.x+.8*uv.y);
          float deposit=smoothstep(.20,.77,.53+.31*sin(p.x*.30+p.y*.17)+.23*sin(p.y*.53-p.x*.21));
          vec3 stones=texture2D(pebbles,uv).rgb,smallStones=texture2D(pebbles,rot*1.52).rgb;
          vec3 sediment=texture2D(bedSand,bedPoint*.35).rgb;
          gravel=pow(mix(stones,smallStones,.43*deposit),vec3(2.2));
          vec3 relief=texture2D(bedRelief,uv).rgb*2.-1.;
          float grazing=dot(relief.xy,sunDirection.xz);
          fine=(1.-smoothstep(.12,.83,footprint))*(1.-smoothstep(35.,120.,viewDistance));
          gravel*=1.+grazing*.38*fine;
          float sandCover=deposit*mix(.32,.72,shoreExposure);
          vec3 floorColor=mix(gravel,pow(sediment,vec3(2.2)),sandCover)*(.74+.26*rockyBed);
          // Refracted light concentrates into short moving streaks in shallow water.
          float rayA=sin(dot(bedPoint,vec2(1.83,.93))+time*.80+1.28*sin(p.y*.69+time*.37));
          float rayB=sin(dot(bedPoint,vec2(-1.16,1.63))-time*.91+.53*sin(p.x*.48-time*.27));
          float focus=exp(-10.*abs(rayA+.68*rayB));
          floorColor*=.95+.55*focus*fine*daylight*exp(-.43*waterDepth);
          vec3 transmission=exp(-path*vec3(.62,.34,.26));
          resolvedBed=floorColor*transmission+deep*(1.-transmission);
          shoal=mix(shoal,resolvedBed,
                    (1.-smoothstep(90.,330.,viewDistance))*(.65+.35*daylight));
        }
        vec3 body=mix(deep,shoal,shallow);
        body=mix(body,resolvedBed,
                 local.y*.64*exp(-waterDepth)*fine);
        vec3 h=normalize(v+sunDirection);
        float rough=.045+.045*fetch*seaState;
        float spec=exp(-dot(h.xz-n.xz,h.xz-n.xz)/(rough*rough));
        vec3 sunlight=vec3(1.,.77,.47)*spec*daylight*(.27+.71*fresnel);
        // Unresolved facets reflect a small angular cone of sky. Wind lanes
        // and the lee of an island have visibly different return even when
        // the camera is too high to resolve individual ripples.
        vec3 skyVeil=vec3(.41,.53,.64);
        float chop=(.10+.42*fetch)*(.53+.47*wind);
        reflectLight=mix(reflectLight,skyVeil,.10*chop);
        float waterSky=clamp(fresnel+.027*chop*(1.-cosV),0.,1.);
        float visibleSun=getShadowMask();
        vec3 radiance=mix(body*mix(.70,1.,visibleSun),reflectLight,waterSky)+sunlight*visibleSun;
        float line=sin(bank*k+phase);
        if(oceanSurf>.0 && bank<36. && footprint<4.){
          // The lip breaks in patches, then its broken whitewater drifts back
          // through the darker runnel. Quiet inland wavelets never whiten en masse.
          vec2 across=vec2(-away.y,away.x);
          vec2 wash=p+away*(.49*sin(angle)-time*.19);
          vec2 warp=texture2D(normalSampler,p*.061+across*.023*time).rg-.5;
          vec2 foamUV=wash*.21+warp*.19+across*.032*sin(angle);
          float lace=texture2D(foamCells,foamUV).r;
          float bubbles=texture2D(foamCells,foamUV*3.71+warp*.13).r;
          float rafts=.5+.5*sin(wash.x*1.01+wash.y*.22+2.9*warp.x)*
                              cos(wash.y*.75-wash.x*.37+3.8*warp.y);
          float foamPatch=texture2D(normalSampler,p*.034-away*time*.024).r;
          float setPulse=group+.27*(foamPatch-.5)+.12*sin(dot(p,vec2(.24,.17))-.23*time);
          float breaker=smoothstep(.64-.19*rafts,.99-.09*rafts,line)*smoothstep(.28,.72,setPulse);
          float trough=smoothstep(-.37,.43,-cos(angle))*(.16+.84*lace)*smoothstep(.28,.79,rafts);
          float backwash=exp(-.32*bank)*trough*(.21+.27*group);
          float aerated=.11+.46*smoothstep(.35,.77,rafts)+.36*lace+.18*bubbles;
          float white=oceanSurf*shoaling*(breaker*aerated+backwash);
          radiance=mix(radiance,vec3(.67,.77,.78)*(.53+.47*daylight),clamp(white,0.,.84));
        }
        gl_FragColor=vec4(radiance,alpha);
        #include <colorspace_fragment>
					#include <fog_fragment>	
				}`

		};

		const material = new ShaderMaterial( {
			name: mirrorShader.name,
      extensions: {derivatives: true},
			uniforms: UniformsUtils.clone( mirrorShader.uniforms ),
			vertexShader: mirrorShader.vertexShader,
			fragmentShader: mirrorShader.fragmentShader,
			lights: true,
			side: side,
			fog: fog
		} );

		material.uniforms[ 'mirrorSampler' ].value = renderTarget.texture;
		material.uniforms[ 'textureMatrix' ].value = textureMatrix;
		material.uniforms[ 'alpha' ].value = alpha;
		material.uniforms[ 'time' ].value = time;
		material.uniforms[ 'normalSampler' ].value = normalSampler;
		material.uniforms[ 'sunColor' ].value = sunColor;
		material.uniforms[ 'waterColor' ].value = waterColor;
		material.uniforms[ 'sunDirection' ].value = sunDirection;
		material.uniforms[ 'distortionScale' ].value = distortionScale;

		material.uniforms[ 'eye' ].value = eye;

		scope.material = material;

		let checkedReflectionType=false;
    scope.onBeforeRender = function ( renderer, scene, camera ) {
      if(scope.userData.lofotenCoast){
        // Near the skerries a larger offset exposes the submerged bed. At flying
        // height more depth separation stabilizes shallow-angle land intersections.
        const q=Math.max(0,Math.min(1,(camera.position.y-scope.position.y-12)/20));
        scope.material.polygonOffsetUnits=2+14*q*q*(3-2*q);
      }
      if(camera.userData.lakeReflection)return;
      if(window.aerieSkipReflection?.(scope))return;
      if(!checkedReflectionType){
        if(!renderer.extensions.has('EXT_color_buffer_float')&&!renderer.extensions.has('EXT_color_buffer_half_float'))renderTarget.texture.type=THREE.UnsignedByteType;
        checkedReflectionType=true;
      }

			mirrorWorldPosition.setFromMatrixPosition( scope.matrixWorld );
			cameraWorldPosition.setFromMatrixPosition( camera.matrixWorld );

			rotationMatrix.extractRotation( scope.matrixWorld );

			normal.set( 0, 0, 1 );
			normal.applyMatrix4( rotationMatrix );

			view.subVectors( mirrorWorldPosition, cameraWorldPosition );

			// Avoid rendering when mirror is facing away

			if ( view.dot( normal ) > 0 ) return;

			view.reflect( normal ).negate();
			view.add( mirrorWorldPosition );

			rotationMatrix.extractRotation( camera.matrixWorld );

			lookAtPosition.set( 0, 0, - 1 );
			lookAtPosition.applyMatrix4( rotationMatrix );
			lookAtPosition.add( cameraWorldPosition );

			target.subVectors( mirrorWorldPosition, lookAtPosition );
			target.reflect( normal ).negate();
			target.add( mirrorWorldPosition );

			mirrorCamera.position.copy( view );
			mirrorCamera.up.set( 0, 1, 0 );
			mirrorCamera.up.applyMatrix4( rotationMatrix );
			mirrorCamera.up.reflect( normal );
			mirrorCamera.lookAt( target );

			mirrorCamera.far = camera.far; // Used in WebGLBackground

			mirrorCamera.updateMatrixWorld();
			mirrorCamera.projectionMatrix.copy( camera.projectionMatrix );

			// Update the texture matrix
			textureMatrix.set(
				0.5, 0.0, 0.0, 0.5,
				0.0, 0.5, 0.0, 0.5,
				0.0, 0.0, 0.5, 0.5,
				0.0, 0.0, 0.0, 1.0
			);
			textureMatrix.multiply( mirrorCamera.projectionMatrix );
			textureMatrix.multiply( mirrorCamera.matrixWorldInverse );

			// Now update projection matrix with new clip plane, implementing code from: http://www.terathon.com/code/oblique.html
			// Paper explaining this technique: http://www.terathon.com/lengyel/Lengyel-Oblique.pdf
			mirrorPlane.setFromNormalAndCoplanarPoint( normal, mirrorWorldPosition );
			mirrorPlane.applyMatrix4( mirrorCamera.matrixWorldInverse );

			clipPlane.set( mirrorPlane.normal.x, mirrorPlane.normal.y, mirrorPlane.normal.z, mirrorPlane.constant );

			const projectionMatrix = mirrorCamera.projectionMatrix;

			q.x = ( Math.sign( clipPlane.x ) + projectionMatrix.elements[ 8 ] ) / projectionMatrix.elements[ 0 ];
			q.y = ( Math.sign( clipPlane.y ) + projectionMatrix.elements[ 9 ] ) / projectionMatrix.elements[ 5 ];
			q.z = - 1.0;
			q.w = ( 1.0 + projectionMatrix.elements[ 10 ] ) / projectionMatrix.elements[ 14 ];

			// Calculate the scaled plane vector
			clipPlane.multiplyScalar( 2.0 / clipPlane.dot( q ) );

			// Replacing the third row of the projection matrix
			projectionMatrix.elements[ 2 ] = clipPlane.x;
			projectionMatrix.elements[ 6 ] = clipPlane.y;
			projectionMatrix.elements[ 10 ] = clipPlane.z + 1.0 - clipBias;
			projectionMatrix.elements[ 14 ] = clipPlane.w;

			eye.setFromMatrixPosition( camera.matrixWorld );

			// Render

			const currentRenderTarget = renderer.getRenderTarget();

			const currentXrEnabled = renderer.xr.enabled;
			const currentShadowAutoUpdate = renderer.shadowMap.autoUpdate;

			scope.visible = false;

			renderer.xr.enabled = false; // Avoid camera modification and recursion
			renderer.shadowMap.autoUpdate = false; // Avoid re-computing shadows

			renderer.setRenderTarget( renderTarget );

			renderer.state.buffers.depth.setMask( true ); // make sure the depth buffer is writable so it can be properly cleared, see #18897

			if ( renderer.autoClear === false ) renderer.clear();
			renderer.render( scene, mirrorCamera );

			scope.visible = true;

			renderer.xr.enabled = currentXrEnabled;
			renderer.shadowMap.autoUpdate = currentShadowAutoUpdate;

			renderer.setRenderTarget( currentRenderTarget );

			// Restore viewport

			const viewport = camera.viewport;

			if ( viewport !== undefined ) {

				renderer.state.viewport( viewport );

			}

		};

	}

}


  const coastGeodata=scene.userData.geodata?.coast;
  const originalSurvey=window.ATLAS_SURVEYS[region];
  const altonModel=region==='winnipesaukee'?window.aerieAltonDepot:null;
  const depotBuildings=altonModel?window.WINNIPESAUKEE_WATERFRONT?.settlement?.buildings:null;
  const altonBank=altonModel&&depotBuildings?.filter(([outline])=>altonModel.exactBox(outline)).length===1
    ?altonModel.shoreline(originalSurvey.shore):null;
  const survey=region==='crater'?{...originalSurvey,shore:window.craterRimShore(originalSurvey.shore)}:
    altonBank?{...originalSurvey,shore:altonBank,shoreHoles:originalSurvey.shoreHoles?.slice()}:originalSurvey;
  if(region==='moosehead')window.refineMooseheadShore(survey);
  if(region==='moosehead'||region==='winnipesaukee')window.refineLakeBays(region,survey);
  if(region==='winnipesaukee')window.makeWinnipesaukeeWaterfront?.refineShoreline(survey.shoreHoles);
  const settings={
    yosemite:{sky:'alaska-evening.jpg',sun:[-.62,.46,.53],stone:[.64,.61,.57],treeH:30,top:2840,cover:.91,launch:[-4600,1780,2300,0,150],low:[-1700,1110,1560,-490,70]},
    crater:{sky:'alaska-evening.jpg',sun:[-.37,.53,-.71],water:1880.62,sea:0x123951,stone:[.43,.385,.337],treeH:21,top:2430,cover:.96,launch:[-3410,1770,-960,-230,315],low:[-2360,1720,600,1630,57]},
    lofoten:{sky:'atlas-qwantani_sunrise_puresky.webp',sun:[-.66,.35,.58],water:0,sea:0x225060,stone:[.37,.38,.37],treeH:6,top:330,cover:.6,launch:[600,2470,-450,-1890,320],low:[310,1680,-770,-1750,56]},
    milford:{flightHalf:6370,sky:'atlas-wasteland_clouds_puresky.webp',sun:[-.4,.43,.71],water:0,sea:0x1c4548,stone:[.34,.37,.36],treeH:17,top:1060,cover:1.15,launch:[2370,3200,-2000,-700,330],low:[2630,4340,560,1900,105]}
  }[region]||window.ATLAS_PROFILES?.[region];
  if(region==='labrador')window.registerBerteNarrows(survey,settings);
  const acadia=region==='acadia';
  const otterPatch=acadia?window.makeOtterSurveyPatch?.():null;
  const surry=region==='surry';
  const dixville=region==='dixville';
  const newEngland=acadia||dixville||region==='moosehead'||region==='winnipesaukee'||surry;
  const waterfront=region==='winnipesaukee'?window.makeWinnipesaukeeWaterfront?.(THREE,scene,texture,
    altonBank?altonModel:null,altonBank?altonModel.landmark:null):null;
  const bytes=s=>Uint8Array.from(atob(s),c=>c.charCodeAt(0));
  const unpack=s=>new Int16Array(bytes(s).buffer), near=unpack(survey.terrain),far=unpack(survey.outer),tight=survey.inner?unpack(survey.inner):null,cover=bytes(survey.canopy);
  const h=survey.half,farH=survey.farHalf,{clamp,smoothstep,lerp}=THREE.MathUtils;
  function sample(grid,half,x,z){
    const n=Math.round(Math.sqrt(grid.length)),u=clamp((x+half)*(n-1)/(half*2),0,n-1),v=clamp((z+half)*(n-1)/(half*2),0,n-1),i=Math.min(n-2,Math.floor(u)),j=Math.min(n-2,Math.floor(v)),a=u-i,b=v-j,k=j*n+i;
    if(a+b<1)return (grid[k]*(1-a-b)+grid[k+1]*a+grid[k+n]*b)*.25;
    return (grid[k+n+1]*(a+b-1)+grid[k+n]*(1-a)+grid[k+1]*(1-b))*.25;
  }
  const [focusX,focusZ]=survey.innerCenter || [0,0];
  // Lac Berté's mapped outline is refined before anything is built from it.
  const berteShore=region==='labrador'?window.refineBerteShore(survey,{level:settings.water+.16,indexLake:makeAtlasWorld.indexLakeOutline,
    dem:(x,z)=>{
      const y=sample(near,h,x,z),r=Math.max(Math.abs(x-focusX),Math.abs(z-focusZ));
      return tight&&r<1450?lerp(sample(tight,1450,x-focusX,z-focusZ),y,smoothstep(r,1395,1450)):y;
    }}):null;
  const inLake=makeAtlasWorld.indexLakeOutline(survey.shore,survey.shoreHoles);
  const notchSurveys=dixville?[
    window.dixvilleTurnoutHeights(),
    ...(window.dixvilleNotchRock?[{x:0,z:300,half:360,grid:unpack(window.dixvilleNotchRock),step:2}]:[]),
    // The two road-facing teeth resolve down to a metre inside the broader gorge survey.
    {x:98,z:370,half:160,grid:unpack(window.dixvilleCrags),step:1},
    ...window.dixvilleBrooks.map(b=>({x:b.x,z:b.z,half:b.half,grid:unpack(b.terrain),step:b.half/96}))
  ]:[];
  const brook=window.aerieRegionalFalls?.[region],localDEM=window.aerieFallsSurveys?.[region];
  const brookGrid=localDEM?unpack(localDEM.terrain):null;
  const insideBrook=(x,z)=>Math.max(Math.abs(x-localDEM.x),Math.abs(z-localDEM.z))<localDEM.half;
  const fjordSurveys=(survey.fallsTerrain||[]).map(area=>({...area,grid:unpack(area.terrain)}));
  const fjordRects=fjordSurveys.map(a=>[a.x-a.half,a.z-a.half,a.x+a.half,a.z+a.half]);
  const cityGrid=survey.cityTerrain?unpack(survey.cityTerrain):null;
  const [cityX,cityZ]=survey.cityCenter||[0,0];
  const uplands=region==='moosehead'?window.mooseheadUplands:null;
  const marineBed=region==='lofoten'&&window.aerieLofotenMarineMask?makeLofotenMarineBed(window.aerieLofotenMarineMask):null;
  function makeLofotenMarineBed(encoded){
    // Ten-metre Kartverket DTM observations are conservatively reduced to twenty-metre
    // chart cells. A strictly zero source return well beyond land sets the marine bed.
    const packed=atob(encoded),cells=new Uint8Array(1800*1800);
    let offset=0;for(let i=0;i<packed.length;i+=2){
      const code=packed.charCodeAt(i)|(packed.charCodeAt(i+1)<<8),length=code&16383,grade=code>>>14;
      if(grade)cells.fill(grade,offset,offset+length);offset+=length;
    }
    if(offset!==cells.length)throw Error('Incomplete Lofoten marine coverage');
    return (x,z,native)=>{
      if(native<-12.||native>45.||x< -17980||x>17980||z< -17980||z>17980)return native;
      const u=(x+18000)/20-.5,v=(z+18000)/20-.5,i=Math.floor(u),j=Math.floor(v),row=j*1800+i;
      const a=u-i,b=v-j;
      const value=(cells[row]*(1-a)+cells[row+1]*a)*(1-b)+(cells[row+1800]*(1-a)+cells[row+1801]*a)*b;
      if(!value)return native;
      // No sounding is available here. Tuck coverage-classified offshore vertices below the rendered water.
      const bed=-.30-1.28*value*value;
      return native+(Math.min(native,bed)-native)*Math.min(value,1.);
    };
  }
  function farHeight(x,z){
    if(uplands){const measured=uplands.sample(x,z);if(measured!==null)return measured;}
    const base=sample(far,farH,x,z);
    if(dixville)return base; // This outer survey already resolves the 3DEP ridges.
    const shore=settings.water===undefined?1:smoothstep(base-settings.water,2,25);
    const result=base+shore*window.rangeRelief(region,x,z);
    return marineBed?marineBed(x,z,result):cabert?cabert.pondBed(x,z,result):result;
  }
  const tableHeight=dixville?window.dixvilleTableHeight:null;
  let ship=null;
  const kineo=region==='moosehead'?window.kineoSurvey:null;
  const landmarkTerrain=window.aerieRegionalLandforms?.get(region);
  const cabertTerrain=region==='labrador'?window.aerieRegionalLandforms.get('cabert'):null;
  const cabert=cabertTerrain?window.makeCabertProfile():null;
  const harborTerrain=region==='lofoten'?window.aerieRegionalLandforms.get('hamnoy'):null;
  const reineWall=region==='lofoten'?window.aerieRegionalLandforms.get('reinebringen'):null;
  const reineTerrain=region==='lofoten'?window.aerieRegionalLandforms.get('reine'):null;
  const offshore=acadia?['eggrock','bakerisland'].map(id=>window.aerieRegionalLandforms.get(id)).filter(Boolean):[];
  const islandAt=(x,z)=>offshore.find(({rect:[l,t,r,b]})=>x>=l&&x<=r&&z>=t&&z<=b);
  const easternSkerries=region==='lofoten'?window.aerieRegionalLandforms.get('korten'):null;
  const yosemiteFallsTerrain=region==='yosemite'?window.aerieRegionalLandforms.get('yosemitefalls'):null;
  const fallsBoundary=yosemiteFallsTerrain?window.makeYosemiteFallsBoundary(THREE,yosemiteFallsTerrain.rect):null;
  const easternSummits=region==='yosemite'?window.aerieRegionalLandforms.get('yosemitesummits'):null;
  const pumiceMode=region==='crater'?new URLSearchParams(location.search).get('pumiceCastle'):'0';
  const loadedCastle=pumiceMode!=='0'&&pumiceMode!=='control'&&typeof window.aeriePumiceBoundary==='function'
    ?window.aerieRegionalLandforms.get('pumicecastle'):null;
  const castleArea=loadedCastle?.rect?.length===4&&loadedCastle.rect.every((value,i)=>value===[5300,1710,5580,1960][i])
    ?loadedCastle:null;
  const craterAreas=region==='crater'?['watchman','cleetwood'].map(name=>window.aerieRegionalLandforms.get(name)):[];
  if(castleArea)craterAreas.push(castleArea);
  let castleSurface=null;
  const castleBoundary=castleArea?window.aeriePumiceBoundary(castleArea.rect):null;
  function craterAreaAt(x,z){return craterAreas.find(a=>x>a.rect[0]&&x<a.rect[2]&&z>a.rect[1]&&z<a.rect[3]);}
  const namedBays=window.aerieLakeBankSites?.[region]||[];
  const bankSurveys=namedBays.map(name=>window.aerieRegionalLandforms.get(name)).filter(Boolean);
  const cityPark=surry?window.keeneRiverPark:null;
  const lucknow=region==='winnipesaukee'?window.makeLucknowSite?.(THREE):null;
  if(lucknow)scene.userData.lucknowEstate=lucknow;
  const measuredTerrain=[lucknow,landmarkTerrain,cabertTerrain,harborTerrain,easternSkerries,reineWall,reineTerrain,easternSummits,yosemiteFallsTerrain,cityPark,...bankSurveys,...craterAreas,...offshore].filter(Boolean);
  function bayAt(x,z){
    for(const bank of bankSurveys){
      const [l,t,r,b]=bank.rect;
      if(x>l&&x<r&&z>t&&z<b)return bank;
    }
  }
  const campSurface=region==='labrador'&&survey.cabin?landmarkTerrain?.surfacePatch(survey.cabin.x,survey.cabin.z,72,(x,z)=>regionalElevation(x,z,false)):null;
  const mountMajorFocus=region==='winnipesaukee'?scene.userData.mountMajorFocus:null;
  let mountMajorTile;
  function preLucknowElevation(x,z,includeIslet=true){
    const mountHeight=mountMajorTile?.height(x,z);
    if(mountHeight!==undefined)return mountHeight;
    const value=stockElevation(x,z,includeIslet);
    const registered=scene.userData.flightGround?.height(x,z,value)??value;
    const surveyed=coastGeodata?.terrain?.(x,z,registered)??registered;
    return otterPatch?otterPatch.elevation(x,z,surveyed):surveyed;
  }
  function elevation(x,z,includeIslet=true){
    const stock=preLucknowElevation(x,z,includeIslet);
    return lucknow?.height(x,z,stock)??window.parkSettlementElevation?.(region,x,z,stock)??stock;
  }
  function stockElevation(x,z,includeIslet=true){
    if(campSurface){const y=campSurface(x,z);if(y!==null)return y;}
    if(tableHeight&&x>=-256&&x<=256&&z>=128&&z<=512){
      const edge=Math.min(x+256,256-x,z-128,512-z);
      const measured=tableHeight(x,z);
      if(edge>=8)return measured;
      return lerp(regionalElevation(x,z,includeIslet),measured,smoothstep(edge,0,8));
    }
    const native=regionalElevation(x,z,includeIslet);
    let base=landmarkTerrain?landmarkTerrain.height(x,z,native):native;
    if(cabertTerrain)base=cabertTerrain.height(x,z,base);
    if(harborTerrain)base=harborTerrain.height(x,z,base);
    if(cityPark)base=cityPark.height(x,z,base);
    if(reineWall)base=reineWall.height(x,z,base);
    if(reineTerrain)base=reineTerrain.height(x,z,base);
    if(easternSkerries)base=easternSkerries.height(x,z,base);
    if(yosemiteFallsTerrain)base=yosemiteFallsTerrain.height(x,z,fallsBoundary.corrected(x,z,base,regionalElevation));
    if(easternSummits)base=easternSummits.height(x,z,base);
    if(acadia){const site=islandAt(x,z);if(site)base=site.height(x,z,base);}
    if(craterAreas.length){
      const site=craterAreaAt(x,z);
      if(site)base=site===castleArea?(castleSurface?.(x,z)??site.height(x,z,base)):site.height(x,z,base);
    }
    if(bankSurveys.length){const bank=bayAt(x,z);if(bank)base=bank.height(x,z,base);}
    if(!brookGrid||!insideBrook(x,z))return kineo?kineo.elevation(x,z,base):base;
    const dx=x-localDEM.x,dz=z-localDEM.z,h=localDEM.half;
    return lerp(sample(brookGrid,h,dx,dz),base,smoothstep(Math.max(Math.abs(dx),Math.abs(dz)),h-18,h));
  }
  function regionalElevation(x,z,includeIslet){
    const r=Math.max(Math.abs(x),Math.abs(z));
    if(r>=h&&!fjordSurveys.some(a=>Math.abs(x-a.x)<a.half&&Math.abs(z-a.z)<a.half))return waterfront?waterfront.elevation((g,span,xx,zz)=>g===far?farHeight(xx,zz):sample(g,span,xx,zz),far,farH,x,z):farHeight(x,z);
    let val=sample(near,h,x,z);
    if(scene.userData.flightRidges)val=scene.userData.flightRidges(x,z,h,val,settings.water);
    const focusDistance=Math.max(Math.abs(x-focusX),Math.abs(z-focusZ));
    if(tight&&focusDistance<1450)val=lerp(sample(tight,1450,x-focusX,z-focusZ),val,smoothstep(focusDistance,1395,1450));
    const cityDistance=Math.max(Math.abs(x-cityX),Math.abs(z-cityZ));
    if(cityGrid&&cityDistance<1450)val=lerp(sample(cityGrid,1450,x-cityX,z-cityZ),val,smoothstep(cityDistance,1395,1450));
    if(r>h-200)val=lerp(val,farHeight(x,z),smoothstep(r,h-200,h));
    // At Gloriette the 2 m notch survey includes returns from the
    // surface of the lake, up to a metre higher than the drawn water.
    // Keep the existing submerged bathymetry beneath the mapped lake.
    // The shoreline test excludes its island and the roads on both banks.
    if(dixville&&inLake(x,z))return Math.min(val,settings.water-.45);
    for(const area of notchSurveys){
      const dx=x-area.x,dz=z-area.z,r=Math.max(Math.abs(dx),Math.abs(dz));
      if(r<area.half)val=lerp(sample(area.grid,area.half,dx,dz),val,smoothstep(r,area.half-7,area.half));
    }
    for(const a of fjordSurveys){const dx=x-a.x,dz=z-a.z,r=Math.max(Math.abs(dx),Math.abs(dz));
      if(r<a.half)val=lerp(sample(a.grid,a.half,dx,dz),val,smoothstep(r,a.half-27,a.half));}
    if(region==='labrador'&&landmarkTerrain&&x> -435&&x<165&&z>1502&&z<1934){
      // The regional chart assigns a generic ten-metre floor to this narrows.
      // Its registered optical bed and dry gravel now occupy the complete
      // high-resolution slot. Let those triangles set the vertical relief.
      const edge=Math.min(x+435,165-x,z-1502,1934-z);
      val=lerp(val,Math.max(val,settings.water+.16),smoothstep(edge,0,20));
    }
    if(berteShore)val=berteShore.bed(x,z,val);
    if(cabert)val=cabert.pondBed(x,z,val);
    if(marineBed)return marineBed(x,z,val);
    if(region!=='crater')return val;
    const bed=shoreDetail.calderaBed(x,z,val);
    return includeIslet&&ship?Math.max(bed,ship.surface(x,z)):bed;
  }
  function growth(x,z){
    if(uplands&&Math.max(Math.abs(x),Math.abs(z))>=h)return uplands.cover(x,z);
    const i=Math.floor((x/h*.5+.5)*384),j=Math.floor((z/h*.5+.5)*384);
    return i>=0&&i<384&&j>=0&&j<384?cover[j*384+i]/255:0;
  }
  const loader=new THREE.TextureLoader();
  function texture(file,repeat=false){const tex=loader.load(file);tex.anisotropy=12;if(repeat)tex.wrapS=tex.wrapT=THREE.RepeatWrapping;return tex;}
  // The solar bearing also locates the illuminated gap in each panorama.
  // Scene-light colors are sRGB. The terrain irradiances below are linear RGB.
  const twilight={
    acadia:{sky:'acadia-night',fog:0x32454d,sun:0xc8d7f2,power:.24,skyFill:0x6e85ae,ground:0x273442,
      diffuse:[.10,.145,.22],beam:[.17,.22,.32]},
    lofoten:{sky:'lofoten-dusk',fog:0x99858d,sun:0xffb680,power:1.06,skyFill:0xbdafc9,ground:0x574d50,
      diffuse:[.34,.34,.46],beam:[1.08,.68,.49]}
  }[region];
  const lightAngles={moosehead:[-84,15.5],winnipesaukee:[-112,4.2],surry:[167,19],yosemite:[157,12.4],crater:[-70,8],lofoten:[-115,4.3],milford:[-71,8]};
  // The modeled Acadia scene uses a low moon over the ESE ocean. Local area
  // coordinates run east/up/south; sky, terrain, objects and water share it.
  const [azimuth,altitude]=(acadia?[31,15]:(settings.lightAngles||lightAngles[region])).map(THREE.MathUtils.degToRad);
  const sun=new THREE.Vector3(Math.cos(azimuth)*Math.cos(altitude),Math.sin(altitude),Math.sin(azimuth)*Math.cos(altitude));
  const skyMap=texture(twilight?twilight.sky+'-sky.webp':settings.skyMap||'atlas-'+region+'-sky.webp');
  skyMap.colorSpace=THREE.SRGBColorSpace;skyMap.wrapS=THREE.RepeatWrapping;
  skyMap.minFilter=acadia?THREE.LinearMipmapLinearFilter:THREE.LinearFilter;skyMap.generateMipmaps=acadia;
  const fog=twilight?.fog??(dixville?0xc5b7b6:region==='milford'?0xb2b9b9:0xb6bfc8);
  scene.fog=new THREE.FogExp2(fog,region==='milford'?.000064:.000042);
  const sunlight=new THREE.DirectionalLight(twilight?.sun??(dixville?0xffc493:0xffdcad),twilight?.power??2.1);
  sunlight.position.copy(sun).multiplyScalar(1000);
  scene.add(sunlight,new THREE.HemisphereLight(twilight?.skyFill??0xdde7fa,twilight?.ground??0x756757,acadia?.38:1.39));
  const sky=new THREE.Mesh(new THREE.SphereGeometry(1,32,18),new THREE.ShaderMaterial({side:THREE.BackSide,depthWrite:false,uniforms:{map:{value:skyMap}},
    vertexShader:'varying vec3 ray;void main(){ray=position;vec4 clip=projectionMatrix*vec4(mat3(viewMatrix)*position,1.);gl_Position=clip.xyww;}',
    fragmentShader:`varying vec3 ray;uniform sampler2D map;void main(){vec3 d=normalize(ray);
      vec2 uv=vec2(.5+atan(d.z,d.x)*.15915494,.5+asin(d.y)*.31830989);
      gl_FragColor=vec4(texture2D(map,uv).rgb,1.);${dixville?`
      // Toward the low sun the panorama ends in a flat lemon strip. Morning
      // haze leaves the horizon paler and greyer than that.
      float lowSky=1.-smoothstep(.015,.13,d.y);
      gl_FragColor.rgb=mix(gl_FragColor.rgb,dot(gl_FragColor.rgb,vec3(.21,.72,.07))*vec3(1.09,.97,.95),.52*lowSky);
      // The panorama's lower half is an orange glow with no land in it. Beyond
      // the surveyed ridges there is only more of the same country in haze.
      if(d.y<.03){
        float bearing=atan(d.z,d.x),soft=max(.0007,fwidth(d.y));
        vec3 air=.25*(texture2D(map,vec2(uv.x-.045,.546)).rgb+texture2D(map,vec2(uv.x+.045,.546)).rgb)
                +.25*(texture2D(map,vec2(uv.x-.015,.532)).rgb+texture2D(map,vec2(uv.x+.015,.532)).rgb);
        air=mix(air,vec3(dot(air,vec3(.21,.72,.07))),.4);
        vec3 land=air;
        float ridgeFar=.0015+.0050*sin(3.*bearing+1.3)+.0030*sin(7.*bearing+.4)+.0016*sin(17.*bearing+2.1)+.0007*sin(43.*bearing);
        float ridgeMid=-.0125+.0060*sin(4.*bearing+4.)+.0034*sin(9.*bearing+1.7)+.0015*sin(23.*bearing+.6)+.0006*sin(57.*bearing+3.);
        float ridgeNear=-.0270+.0068*sin(5.*bearing+2.2)+.0036*sin(11.*bearing+5.1)+.0017*sin(29.*bearing+1.)+.0007*sin(71.*bearing);
        land=mix(land,mix(air,vec3(.20,.24,.34),.34),smoothstep(-soft,soft,ridgeFar-d.y));
        land=mix(land,mix(air,vec3(.12,.14,.21),.54),smoothstep(-soft,soft,ridgeMid-d.y));
        land=mix(land,mix(air,vec3(.085,.084,.11),.70),smoothstep(-soft,soft,ridgeNear-d.y));
        land=mix(land,mix(air,vec3(.075,.062,.052),.76),smoothstep(.030,.085,ridgeNear-d.y));
        gl_FragColor.rgb=mix(land,gl_FragColor.rgb,smoothstep(.006,.030,d.y));
      }`:''}${region==='lofoten'?`
      // High and away from a low arctic sun the clear sky is slate blue. The
      // photograph is violet there. Its horizon band and lit cloud stay.
      float aside=1.-smoothstep(.35,.80,dot(normalize(d.xz+1.e-5),normalize(vec2(${sun.x.toFixed(4)},${sun.z.toFixed(4)}))));
      float warm=smoothstep(.95,1.35,gl_FragColor.r/max(.01,gl_FragColor.b));
      gl_FragColor.rgb=mix(gl_FragColor.rgb,dot(gl_FragColor.rgb,vec3(.21,.72,.07))*vec3(.72,1.04,1.62),
        aside*smoothstep(.06,.28,d.y)*(1.-warm));`:''}
      #include <colorspace_fragment>
    }`}));
  sky.frustumCulled=false;sky.renderOrder=-1000;scene.add(sky);
  const geology='jointed';
  const aerial=texture('atlas-'+region+'-photo.webp'),ranges=texture('atlas-'+region+'-ranges.webp'),stone=texture('atlas-'+geology+'-rock.webp',true),sod=texture('field-ground-scans.webp');
  const color=new THREE.Color(fog);
  const terrainLight=texture('atlas-'+region+'-light.webp'),fracture=texture('atlas-'+geology+'-relief.webp',true);
  const canopyMap=new THREE.DataTexture(cover,384,384,THREE.RedFormat);
  canopyMap.minFilter=canopyMap.magFilter=THREE.LinearFilter;canopyMap.needsUpdate=true;
  const localShoreMask=surry||dixville;
  const terrain=new THREE.ShaderMaterial({uniforms:{terrainLight:{value:terrainLight},fracture:{value:fracture},canopyMap:{value:canopyMap},temperate:{value:newEngland?1:0},shoreLevel:{value:settings.water===undefined?-10000:settings.water+.16},arctic:{value:region==='lofoten'?1:0},aerial:{value:aerial},ranges:{value:ranges},rockScan:{value:stone},sod:{value:sod},sun:{value:sun},halfMap:{value:h},farSpan:{value:2*farH},stoneTint:{value:new THREE.Vector3(...settings.stone)},haze:{value:color},desert:{value:0}},
    vertexShader:'varying vec3 wp,norm;void main(){wp=position;norm=normal;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
    fragmentShader:`uniform sampler2D terrainLight,fracture,canopyMap,aerial,ranges,rockScan,sod;uniform vec3 sun,stoneTint,haze;uniform float halfMap,farSpan,desert,shoreLevel,arctic,temperate;varying vec3 wp,norm;
      ${window.aerieFieldShader(region)}
      float lum(vec3 c){return dot(c,vec3(.26,.58,.16));}
      ${region==='lofoten'?`
      // Coastal moor from the air. The survey photograph holds 3 m pixels, so
      // grass, bog, stones and paths are laid over it in world metres.
      float moorHash(vec2 p){vec3 q=fract(p.xyx*vec3(.1031,.1030,.0973));q+=dot(q,q.yzx+33.33);return fract((q.x+q.y)*q.z);}
      float moorNoise(vec2 p){vec2 i=floor(p),f=p-i;f=f*f*(3.-2.*f);
        return mix(mix(moorHash(i),moorHash(i+vec2(1.,0.)),f.x),mix(moorHash(i+vec2(0.,1.)),moorHash(i+1.),f.x),f.y);}
      // Settles to its mean once a cell is down to about a pixel.
      float moorSeen(vec2 p,float cell,float px){float keep=1.-smoothstep(.6,1.3,px/cell);
        return keep>0.?mix(.5,moorNoise(mat2(.80,.60,-.60,.80)*p/cell+cell*7.3),keep):.5;}
      // One stone at most per cell: rgb its colour, a its cover of the pixel.
      // Seen low, a stone is drawn out along the view so that it stands up.
      vec4 moorStone(vec2 p,float cell,float odds,float px,vec2 toSun,vec2 ahead,float stand,float tone){
        vec2 q=mat2(.92,.39,-.39,.92)*p/cell,id=floor(q);
        if(moorHash(id+17.3)>odds)return vec4(0.);
        float r=(.10+.20*moorHash(id+5.1))*cell;
        vec2 away=(fract(q)-.5-.30*(vec2(moorHash(id),moorHash(id+9.7))-.5))*cell;
        vec2 d=mat2(.92,-.39,.39,.92)*away;
        d-=ahead*dot(d,ahead)*(1.-stand);
        d*=1.+.45*(moorNoise(p*2.1/r)-.5);
        float body=clamp((r-length(d))/px+.5,0.,1.)*min(1.,2.4*r/px);
        float thrown=clamp((r*1.1-length(d+toSun*r*.75+ahead*r*.35))/px+.5,0.,1.)*min(1.,2.4*r/px);
        float lit=clamp(.5+(dot(d,ahead)*.8+dot(d,toSun)*.45)/r,0.,1.);
        vec3 gneiss=tone*vec3(1.02,1.03,1.04)*mix(.66,1.26,lit)*(.82+.36*moorNoise(p*3.1/r));
        gneiss=mix(gneiss,tone*vec3(1.20,1.27,1.07),.6*smoothstep(.60,.75,moorNoise(p*1.7/r+3.))*lit);
        return vec4(mix(tone*vec3(.45,.48,.40),gneiss,body/max(.001,max(body,thrown))),max(body,.7*thrown));
      }
      vec3 lofotenMoor(vec3 c,vec3 at,vec3 normal,vec3 sunAt,float range,float cover,float above){
        vec3 dx=dFdx(at),dy=dFdy(at);
        // nearer the long side of the footprint, so low views do not break into dashes
        float px=max(.02,mix(sqrt(length(dx)*length(dy)),max(length(dx),length(dy)),.35));
        vec3 view=normalize(at-cameraPosition);
        // paths follow a level line of a slow warped field
        vec2 xz=at.xz,wind=xz+38.*(vec2(moorNoise(xz/61.),moorNoise(xz/53.+31.))-.5);
        float trail=moorNoise(wind/137.+4.7),second=moorNoise(mat2(.6,.8,-.8,.6)*wind/89.+19.);
        float trailStep=max(1.e-5,fwidth(trail)),secondStep=max(1.e-5,fwidth(second));
        // Sheer faces: the photograph has only smeared pixels here, so joints,
        // blocks and grassy ledges are laid on in metres up and along the face.
        float sheer=(1.-smoothstep(.60,.82,normal.y))*smoothstep(1.5,7.,above)*(1.-smoothstep(1300.,2600.,range));
        if(sheer>.004){
          float side=smoothstep(.36,.64,abs(normal.x)/(abs(normal.x)+abs(normal.z)+.001));
          vec2 warp=5.6*(vec2(moorNoise(at.xz/9.+at.y/13.),moorNoise(at.zx/11.-at.y/7.))-.5);
          vec2 qa=vec2(at.z,at.y+.21*at.z)+warp,qb=vec2(at.x,at.y+.16*at.x)+warp;
          #define MOOR_FACE(scale,shift,cell) mix(moorSeen(qb*scale+shift,cell,px),moorSeen(qa*scale+shift,cell,px),side)
          float block=MOOR_FACE(vec2(1.,.55),vec2(37.,11.),6.5),stone=MOOR_FACE(vec2(1.,.8),vec2(7.,3.),1.7);
          float split=MOOR_FACE(vec2(1.,.16),vec2(3.,71.),2.9);
          float ledge=MOOR_FACE(vec2(.24,1.),vec2(53.,29.),3.8);
          float over=MOOR_FACE(vec2(.24,1.),vec2(53.,29.)+vec2(0.,1.2),3.8);
          float lichen=MOOR_FACE(vec2(1.,1.),vec2(91.,17.),2.3);
          float grey=dot(c,vec3(.26,.58,.16));
          vec3 face=c*(1.+.46*(block-.5))*(1.+.34*(stone-.5));
          // open joints, each with a lit edge beside the dark
          float seen=1.-smoothstep(.6,1.2,px/2.9);
          face*=1.-.48*(1.-smoothstep(.015,.085,abs(split-.52)))*seen;
          face*=1.+.24*(1.-smoothstep(.015,.075,abs(split-.40)))*seen;
          face=mix(face,grey*vec3(1.30,1.34,1.24),.55*smoothstep(.66,.78,lichen));
          float shelf=smoothstep(.60,.70,ledge)*smoothstep(.30,.55,normal.y);
          face=mix(face,grey*vec3(1.02,1.05,.70)*(.70+.75*stone),.48*shelf*smoothstep(.36,.64,block));
          face*=1.-.26*smoothstep(.60,.70,over)*(1.-smoothstep(.60,.70,ledge))*smoothstep(.36,.64,block);
          #undef MOOR_FACE
          c=mix(c,face,sheer);
        }
        float open=smoothstep(.56,.80,normal.y)*smoothstep(.35,2.2,above)*(1.-smoothstep(2600.,4200.,range));
        if(open<.004)return c;
        // the photograph's rosy streaks are bare gravel
        c=mix(c,dot(c,vec3(.26,.58,.16))*vec3(1.06,1.,.90),.7*open*smoothstep(1.10,1.32,c.r/max(.02,c.g)));
        float ground=open*smoothstep(.02,.20,cover);
        if(ground<.004)return c;
        float wide=moorSeen(xz,31.,px),mound=moorSeen(xz+11.,8.5,px),tuft=moorSeen(xz+5.,2.6,px),blade=moorSeen(xz,.8,px);
        float tone=dot(c,vec3(.26,.58,.16));
        // sward: olive, cured straw on the humps, dark crowberry between
        vec3 turf=c;
        turf=mix(turf,tone*vec3(1.17,1.09,.74),.45*smoothstep(.49,.66,mound*.6+wide*.4+.3*(tuft-.5)));
        float heathy=smoothstep(.53,.63,moorSeen(xz+71.,13.,px)*.55+moorSeen(xz+37.,4.4,px)*.45);
        turf=mix(turf,tone*vec3(.70,.70,.55),.70*heathy);
        turf*=(1.+.16*(mound-.5))*(1.+.30*(tuft-.5))*(1.+.28*(blade-.5));
        // hummocks are shaded on the side away from the low sun
        vec2 toSun=sunAt.xz/max(.001,length(sunAt.xz));
        turf*=clamp(1.+.45*(moorSeen(xz+11.+toSun*2.4,8.5,px)-mound)+.45*(moorSeen(xz+5.+toSun*.8,2.6,px)-tuft),.84,1.16);
        // bog lies on the flats: rusty sedge, black peat and small pools
        float flatness=smoothstep(.89,.965,normal.y);
        float wet=moorSeen(xz+211.,43.,px)*.55+moorSeen(xz+97.,13.,px)*.45;
        float bog=flatness*smoothstep(.54,.58,wet);
        vec3 sedge=mix(tone*vec3(1.20,.98,.66),tone*vec3(1.00,.98,.64),smoothstep(.35,.65,moorSeen(xz+19.,5.,px)))*(.74+.28*blade+.20*tuft);
        sedge=mix(sedge,tone*vec3(.58,.52,.46),smoothstep(.56,.66,moorSeen(xz+53.,5.5,px)*.7+tuft*.3));
        turf=mix(turf,sedge,.50*bog);
        float pool=flatness*smoothstep(.665,.685,wet)*smoothstep(.57,.63,moorSeen(xz+7.,7.,px));
        turf=mix(turf,mix(vec3(.27,.29,.33),tone*vec3(.50,.50,.46),smoothstep(.50,.70,moorSeen(xz+8.,2.4,px))),.65*pool);
        // bare gneiss and boulder fields gather where the ground steepens
        float steep=1.-smoothstep(.72,.95,normal.y);
        float crag=smoothstep(.62-.10*steep,.66-.10*steep,moorSeen(xz+131.,23.,px)*.55+moorSeen(xz+29.,6.5,px)*.45);
        vec3 slab=tone*vec3(1.02,1.03,1.04)*mix(.80,1.22,smoothstep(.3,.7,moorSeen(xz+3.,4.2,px)))*(.82+.36*blade);
        slab*=1.-.35*smoothstep(.56,.64,moorSeen(vec2(xz.x*.35,xz.y)+61.,2.2,px));
        turf=mix(turf,slab,crag*(.50+.40*steep));
        float field=smoothstep(.45,.72,moorSeen(xz+301.,57.,px)+.3*steep);
        vec2 ahead=view.xz/max(.001,length(view.xz));
        float stand=clamp(2.8*dot(-view,normal),.32,1.);
        if(px<4.5){
          vec4 big=moorStone(xz,11.,.03+.27*field,px,toSun,ahead,stand,tone);
          turf=mix(turf,big.rgb,big.a*(1.-smoothstep(3.2,4.5,px)));
          if(px<2.2){vec4 small=moorStone(xz+43.,3.8,.02+.22*field,px,toSun,ahead,stand,tone);turf=mix(turf,small.rgb,small.a*(1.-smoothstep(1.4,2.2,px)));}
        }
        // trodden earth and peat, never ruled
        float halfWide=.9+.8*moorNoise(xz/9.);
        float way=max(clamp(halfWide/px+.5-abs(trail-.5)/trailStep,0.,1.),
          .8*clamp(halfWide*.7/px+.5-abs(second-.47)/secondStep,0.,1.)*smoothstep(.45,.55,moorNoise(xz/173.)));
        way*=min(1.,2.6*halfWide/px)*smoothstep(.84,.93,normal.y)*(1.-.7*bog);
        turf=mix(turf,tone*mix(vec3(1.34,1.16,.90),vec3(.72,.60,.48),smoothstep(.40,.65,moorNoise(xz/3.7)))*(.85+.3*blade),.80*way);
        // keeps the mean colour of the photograph
        return mix(c,turf*vec3(1.05,1.09,1.08),ground);
      }
      `:''}
      void main(){
        // Coastal DEMs store open water as a flat zero-height plate. It must
        // stay out of the reflection camera as well as the main view.
        ${settings.water!==undefined&&!survey.shore?.length?'if(wp.y<shoreLevel+.001)discard;':''}
        vec2 xz=wp.xz,photoUv=vec2(xz.x,-xz.y)/(halfMap*2.)+.5;
        float extent=max(abs(xz.x),abs(xz.y)),d=distance(wp,cameraPosition);
        vec3 photo=mix(texture2D(aerial,photoUv).rgb,texture2D(ranges,vec2(xz.x,-xz.y)/farSpan+.5).rgb,smoothstep(halfMap-160.,halfMap,extent));
        photo=mix(photo,vec3(lum(photo)),arctic*.27);
        vec3 normal=normalize(norm);${dixville?`
        // The autumn imagery caught the hay meadow and bare lots round the
        // hotel orange and pale. In early October this is rough meadow, tired
        // green going to straw.
        float balsamsMeadow=(1.-smoothstep(.82,1.08,length((xz-vec2(-420.,-400.))/vec2(560.,420.))))
          *smoothstep(.70,.86,normal.y)*smoothstep(.4,1.6,wp.y-shoreLevel);
        if(balsamsMeadow>0.){
          balsamsMeadow*=1.-.7*smoothstep(.40,.80,texture2D(canopyMap,xz/(2.*halfMap)+.5).r);
          float broadField=fieldGrain(xz*.033+vec2(3.1,7.7)),tussock=fieldGrain(xz*.19+vec2(9.2,1.3));
          float fleck=mix(.5,fieldGrain(xz*1.1+vec2(2.2,5.9)),1.-smoothstep(60.,220.,d));
          vec3 rough=mix(vec3(.30,.33,.15),vec3(.46,.40,.20),smoothstep(.22,.82,broadField+.55*(tussock-.5)));
          // Lawns by the hotel are still mown: one even, duller green.
          rough=mix(rough,vec3(.27,.33,.15),.75*(1.-smoothstep(110.,230.,length(xz-vec2(-215.,-330.)))));
          rough*=.82+.18*tussock+.18*fleck+.25*clamp(lum(photo)-.55,-.2,.2);
          photo=mix(photo,rough,balsamsMeadow);
        }
#ifdef BALSAMS_PARK
        balsamsKeep=max(balsamsKeep,.85*balsamsMeadow);
#endif`:''}
        float veg=smoothstep(.0,.075,photo.g-.94*photo.r)*smoothstep(.0,.055,photo.g-photo.b);
        float dense=temperate*texture2D(canopyMap,xz/(2.*halfMap)+.5).r*(1.-smoothstep(halfMap-100.,halfMap,extent));
        // An orthophoto has almost no projected footprint on a vertical wall.
        // Dark crown shadows, sky and water pixels at the cliff lip otherwise
        // smear the entire height of a cliff face. Keep them on horizontal land.
        float orthoCoverage=smoothstep(.18,.70,normal.y);
        dense*=orthoCoverage;
        veg=max(veg*orthoCoverage,dense);${dixville?`
        veg=max(veg,.92*balsamsMeadow);`:''}
        float snow=smoothstep(.53,.82,min(min(photo.r,photo.b),photo.g));
        float face=1.-smoothstep(.45,.89,normal.y);
        float materialWeight=max(1.-orthoCoverage,(1.-veg*.97)*(1.-snow)*(.14+.80*face))*(1.-smoothstep(4800.,14500.,d));
        float axis=abs(normal.x)/(abs(normal.x)+abs(normal.z)+.001);
        float strataY=wp.y+wp.x*.068+wp.z*.11+3.*sin(wp.z*.019);
        vec2 a=vec2(wp.z,strataY),b=vec2(wp.x,strataY);
        // Interleaved fissures vary across the face, with a coarser joint set
        // across ridges. World coordinates keep detail stable during approach.
        vec2 warp=vec2(sin(wp.z*.013)+cos(wp.x*.008),sin(wp.x*.014)+cos(wp.z*.017));
        vec2 texScale=mix(vec2(.033,.035),vec2(.037,.064),desert);
        vec2 uva=a*texScale+warp*.085,uvb=b*texScale+warp*.085;
        vec3 viewDir=normalize(cameraPosition-wp);
        float closeRelief=(1.-smoothstep(26.,170.,d))*face;
        vec2 parA=(texture2D(fracture,uva).b-.5)*viewDir.zy*(.062*closeRelief);
        vec2 parB=(texture2D(fracture,uvb).b-.5)*viewDir.xy*(.062*closeRelief);
        uva+=parA;uvb+=parB;
        vec3 scan=mix(texture2D(rockScan,uvb).rgb,texture2D(rockScan,uva).rgb,axis);
        vec3 wide=mix(texture2D(rockScan,b*vec2(.0052,.0085)-warp*.018+.27).rgb,
                      texture2D(rockScan,a*vec2(.0052,.0085)-warp*.018+.27).rgb,axis);
        float grit=lum(soilCapture(sod,(a*.75+b*.25)*.12,4.).rgb);
        float cliff=lum(scan),fissure=lum(wide);
        float layers=desert*(.026*sin(strataY*.60)+.02*sin(strataY*1.6));
        vec3 lithology=stoneTint*(.32+cliff*.99+fissure*.72+layers+(.11*grit));
        lithology*=mix(vec3(1.),scan/max(.06,cliff),.21+.19*desert);
        lithology*=1.+.35*temperate*face;
        ${region==='crater'&&window.aerieCloseMaterial?.fieldShader?`
        vec3 cliffDx=dFdx(wp),cliffDy=dFdy(wp);
        float pumice=closeFieldWeight(cliffDx,cliffDy,d)*(1.-smoothstep(.32,.74,veg))*(1.-snow);
        pumice*=smoothstep(7.,28.,wp.y-shoreLevel);
        if(pumice>.006){
          float mineral=fieldCloseRock(sod,wp,cliffDx,cliffDy,normal,10.);
          lithology*=1.+pumice*mineral*.55;
        }
        `:''}
        /* exposed field geology */
        float photoGain=.58+.69*clamp(lum(photo)*1.45,0.,1.);
        vec3 stoneColor=lithology*mix(.99,photoGain,orthoCoverage);
        vec3 c=mix(photo,stoneColor,materialWeight);
        // Pale caprock and rust-red silt alternate locally in the Claron beds;
        // retain the photographed variation instead of applying a single orange tint.
        float bedding=desert*(1.-veg);
        c=mix(c,vec3(lum(c)),.12*bedding);
        float sediment=(cliff-.31)*.85+(fissure-.32)*.43;
        c*=1.+bedding*sediment*(.32+.53*face)*(1.-smoothstep(750.,3400.,d));
        float radial=max(abs(photoUv.x-.5),abs(photoUv.y-.5));
        float inside=1.-smoothstep(.475,.5,radial);
        vec3 occ=mix(vec3(1.,.94,.5),texture2D(terrainLight,photoUv).rgb,inside);
        vec3 microX=texture2D(fracture,uva).rgb*2.-1.;
        vec3 microZ=texture2D(fracture,uvb).rgb*2.-1.;
        vec3 micro=mix(vec3(microZ.x,microZ.y,0.),vec3(0.,microX.y,microX.x),axis);
        vec3 relieved=normalize(normal+micro*(.68*face*(1.-veg))*(1.-smoothstep(350.,2900.,d)));
        float incidence=max(0.,dot(relieved,sun)),sunlit=occ.r;
        // Microfacet response, measured sky exposure and cast terrain shadows
        // separate cliff faces while retaining detail in the surveyed aerial color.
        c=mix(c,photo*vec3(.72,.76,.73),dense*.80);
        float surveyedCover=texture2D(canopyMap,clamp(xz/(2.*halfMap)+.5,0.,1.)).r*inside;
        float treeZone=1.-smoothstep(${(settings.top-120).toFixed(1)},${(settings.top+70).toFixed(1)},wp.y);
        float woody=treeZone*max(surveyedCover,veg*.83);${dixville?'woody*=1.-.85*balsamsMeadow;':''}
        float natural=smoothstep(.48,.88,normal.y)*(1.-snow);
        ${surry?'natural*=mix(1.,smoothstep(.017,.09,photo.g-(photo.r*.83+photo.b*.17)),cityBlend);':''}
        ${newEngland||region==='labrador'?'natural*=max(.10,smoothstep(.07,.42,max(veg,surveyedCover)));':''}
        float wetMargin=1.-smoothstep(1.5,20.,abs(wp.y-shoreLevel));
        c=regionalSoil(sod,wp,normal,c,sun,d,woody,wetMargin,natural);
        float green=smoothstep(.025,.15,c.g-(c.r+c.b)*.45);
        c=mix(c,vec3(lum(c)),green*(.12+.22*arctic));
        c*=vec3(1.025,.999,.965);
        float skyView=occ.g,relief=(occ.b-.5)*(1.-.68*veg);
        vec3 ambient=vec3(${twilight?twilight.diffuse.join(','):'.51,.61,.76'})*(.66+.34*max(normal.y,0.))*(.69+.31*skyView);
        vec3 direct=vec3(${twilight?twilight.beam.join(','):'1.25,.98,.69'})${acadia?'*incidence*(1. /* direct terrain visibility */)':'*(.14+1.02*incidence)*sunlit'};
        ambient*=mix(vec3(1.),vec3(.74,.87,1.02),desert*(1.-.63*skyView));
        c=pow(max(c,vec3(0.)),vec3(2.2))*(ambient+direct)*(1.+(.32+.42*desert)*relief);
        /* landscape atlas */
        ${region==='lofoten'?`
        // Diffuse skylight reaches the ribs of the fjord even when the
        // ridge cuts off the low sun. Read the runnels in two vertical
        // projections and follow the measured face down to the waterline.
        vec2 cutX=a/vec2(148.,398.)+.056*warp;
        vec2 cutZ=b/vec2(148.,398.)-.049*warp;
        vec2 rockX=texture2D(fracture,cutX).rg*2.-1.;
        vec2 rockZ=texture2D(fracture,cutZ).rg*2.-1.;
        vec3 splitFace=vec3(rockZ.x*(1.-axis),mix(rockZ.y,rockX.y,axis),rockX.x*axis);
        vec3 rockN=normalize(normal+1.73*(splitFace-normal*dot(normal,splitFace)));
        float raking=dot(rockN-normal,sun)*sunlit;
        float skySide=rockN.y-normal.y;
        float lip=clamp(1.67*skySide+2.31*raking+1.95*(fissure-.36),-1.64,1.08);
        float scarp=smoothstep(.034,.34,1.-normal.y)*smoothstep(4.,81.,wp.y-shoreLevel)*
                    smoothstep(28.,171.,d)*(1.-smoothstep(4300.,8700.,d));
        vec3 wetStone=mix(vec3(.55,.68,.86),vec3(1.21,1.08,.89),smoothstep(-.63,.62,lip));
        vec3 litRock=(c+.012*skyView*vec3(.43,.71,1.))*wetStone*exp2(lip);
        c=mix(c,litRock,scarp*(1.-.86*snow)*(1.-.53*veg));
        // Block direct light at the fjord wall before adding aerial haze.
        // The shaded slope still sees the whole open sky above the ridge.
        vec3 sunShare=direct/max(ambient+direct,vec3(.001));
        c*=1.-(1.-(1. /* direct terrain visibility */))*min(sunShare,vec3(.59,.54,.46));`:''}
        /* lake bank surface */
        /* canopy transmission */
        ${(newEngland&&!acadia)||region==='labrador'?`
        {
          // Survey occlusion only removes sunlight. A shaded surface still
          // sees the lake, sky and neighbouring stands. Resolve this before
          // adding the light scattered between the observer and the land.
          float solarVisibility=1. /* direct terrain visibility */;
          vec3 beamShare=direct/max(vec3(.001),direct+ambient);
          c*=1.-(1.-solarVisibility)*min(beamShare,vec3(.63,.57,.48));
          float shelter=1.-solarVisibility*sunlit;
          float openSky=clamp(.35+.65*skyView,.18,1.);
          float skyWindow=.46+.54*max(.0,normal.y);
          float lake=1.-smoothstep(18.,257.,wp.y-shoreLevel);
          float wall=1.-smoothstep(.20,.78,normal.y);
          vec3 diffuse=vec3(.49,.57,.68)*skyWindow*openSky;
          vec3 waterFill=vec3(.28,.46,.67)*wall*lake;
          float reserve=1.-smoothstep(.058,.32,lum(c));
          c+=c*(diffuse+waterFill)*reserve*(.31+1.51*shelter);
        }
        `:''}
        ${region==='lofoten'?`
        vec3 moorIn=pow(max(c,vec3(0.)),vec3(1./2.2));
        float moorCover=max(veg,max(surveyedCover*.5,smoothstep(.0,.04,moorIn.g-.97*moorIn.r)));
        c=pow(max(lofotenMoor(moorIn,wp,normal,sun,d,moorCover,wp.y-shoreLevel),vec3(0.)),vec3(2.2));`:''}
        float dep=1.-exp(-d*(.000032-.000007*temperate));
        // A long path facing the low sun warms exposed slopes. Shaded
        // ridges receive mainly blue skylight even on the same bearing.
        float viewSun=dot(normalize(wp-cameraPosition),sun);
        float pathGlow=pow(max(0.,viewSun),12.)*sunlit;
        vec3 pathTint=mix(vec3(.38,.58,.83),vec3(1.19,1.02,.85),pathGlow);
        vec3 aerialHaze=haze*mix(vec3(.79,.86,1.0),vec3(1.12,1.01,.88),.5+.5*viewSun);
        aerialHaze*=mix(vec3(1.),pathTint,smoothstep(1150.,9200.,d));
        gl_FragColor=vec4(mix(c,aerialHaze,dep*(.72+.28*skyView)),1.);
        #include <colorspace_fragment>
      }`});
  if(coastGeodata)coastGeodata.ground(terrain);
  const spectral=scene.userData.geodata?.spectral;
  // Table Rock already uses the sixteen available fragment samplers.
  if(!dixville)spectral?.ground(terrain,'float veg=smoothstep', {
    color:'photo',point:'xz',protection:'smoothstep(2.,14.,wp.y-shoreLevel)*smoothstep(.36,.83,normal.y)'
  });
  // Jointed pink granite, built in world metres: two crossing upright joint
  // sets and uneven sheeting breaks, so blocks stand in columns and no two match.
  const acadiaGranite=`
    vec2 ottShift=vec2(0.);
    float ottHash(vec3 p){
      p=fract(p*vec3(.1031,.11369,.13787));
      p+=dot(p,p.yzx+19.19);
      return fract((p.x+p.y)*p.z);
    }
    float ottNoise(vec3 p){
      vec3 i=floor(p),f=fract(p),u=f*f*(3.-2.*f);
      vec4 a=vec4(ottHash(i),ottHash(i+vec3(1,0,0)),ottHash(i+vec3(0,1,0)),ottHash(i+vec3(1,1,0)));
      vec4 b=vec4(ottHash(i+vec3(0,0,1)),ottHash(i+vec3(1,0,1)),ottHash(i+vec3(0,1,1)),ottHash(i+vec3(1,1,1)));
      vec4 k=mix(a,b,u.z);
      return mix(mix(k.x,k.y,u.x),mix(k.z,k.w,u.x),u.y);
    }
    // One set of unevenly spaced joints. x: cell, y and z: metres to the
    // joint below and above the point.
    vec3 ottCut(float x,float spacing,float seed){
      float c=x/spacing,i=floor(c);
      float lo=i+.78*(ottHash(vec3(i,seed,1.7))-.5),hi=i+1.+.78*(ottHash(vec3(i+1.,seed,1.7))-.5);
      if(c<lo){i-=1.;hi=lo;lo=i+.78*(ottHash(vec3(i,seed,1.7))-.5);}
      else if(c>hi){i+=1.;lo=hi;hi=i+1.+.78*(ottHash(vec3(i+1.,seed,1.7))-.5);}
      return vec3(i,(c-lo)*spacing,(hi-c)*spacing);
    }
    // Share of a pixel covered by an open joint of half width w.
    float ottGap(float d,float w,float px){
      float reach=max(w,.5*px);
      return (1.-smoothstep(reach-.5*px,reach+.5*px,d))*min(1.,w/reach);
    }
    vec3 ottStone(vec3 p,vec3 n,float tide,float px,out vec3 facet,out float shade){
      float broad=ottNoise(p*.047),middle=ottNoise(p*.19+4.7);
      // Broken rock, not masonry: the joints wander at every size.
      vec3 rag=vec3(ottNoise(p*.8),ottNoise(p*.8+5.2),ottNoise(p*.8+9.4))-.5;
      vec3 burr=vec3(ottNoise(p*2.6),ottNoise(p*2.6+3.),ottNoise(p*2.6+7.))-.5;
      vec3 q=p+rag*1.15+burr*.34*(1.-smoothstep(.15,.6,px));
      q.x+=2.6*(ottNoise(p*.12)-.5)+.16*p.y;
      q.z+=2.6*(ottNoise(p*.11+3.1)-.5)-.13*p.y;
      q.y+=1.6*(ottNoise(p*.14+7.3)-.5)+.09*p.x+.06*p.z;
      mat2 strike=mat2(.946,.325,-.325,.946);
      q.xz=strike*q.xz;
      vec3 m=n;m.xz=strike*m.xz;
      vec3 a=ottCut(q.x,3.9,11.),b=ottCut(q.z,3.1,23.);
      float column=ottHash(vec3(a.x,b.x,3.));
      vec3 h=ottCut(q.y+7.*column,2.3+2.4*ottHash(vec3(floor(a.x*.5),floor(b.x*.5),8.)),37.);
      vec3 id=vec3(a.x,h.x,b.x);
      float key=ottHash(id+.31),proud=ottHash(id+4.7);
      ottShift=vec2(ottHash(id+9.1),ottHash(id+13.3));
      // A joint that runs along a face has no line on it.
      vec3 across=max(vec3(.2),sqrt(max(vec3(0.),1.-m*m)));
      float see=1.-smoothstep(.5,1.6,px);
      // Most joints are tight for part of their length and gape elsewhere.
      float ka=ottHash(vec3(a.x+step(a.z,a.y),2.,6.)),kb=ottHash(vec3(b.x+step(b.z,b.y),4.,6.));
      float kh=ottHash(vec3(h.x+step(h.z,h.y),column,6.));
      float gape=ottNoise(p*.43+2.)-.5,gapeB=ottNoise(p*.57+8.)-.5;
      float open=ottGap(min(a.y,a.z)/across.x,.035+.24*ka*ka,px)*smoothstep(.2,.65,ka+1.5*gape)*smoothstep(.22,.5,across.x);
      open=max(open,ottGap(min(b.y,b.z)/across.z,.035+.21*kb*kb,px)*smoothstep(.2,.65,kb+1.5*gapeB)*smoothstep(.22,.5,across.z));
      open=max(open,ottGap(min(h.y,h.z)/across.y,.012+.12*kh*kh,px)*smoothstep(.2,.65,kh-1.5*gape)*smoothstep(.22,.5,across.y)*(1.-smoothstep(.45,.75,n.y)));
      // Short oblique fractures break the larger blocks.
      vec3 u=ottCut(q.x+.8*q.y+2.*key,1.35,51.),v=ottCut(q.z-.65*q.y+2.*proud,1.6,67.);
      float fine=max(ottGap(min(u.y,u.z),.014,px)*smoothstep(.45,.75,ottNoise(p*.9+u.x)),
                     ottGap(min(v.y,v.z),.014,px)*smoothstep(.45,.75,ottNoise(p*.9+v.x+17.)));
      // The block above either overhangs this one or stands back from it.
      float above=ottHash(vec3(a.x,h.x+1.,b.x)+4.7)-proud;
      float sheer=1.-smoothstep(.45,.85,n.y);
      float under=sheer*max(0.,above)*(1.-smoothstep(0.,.25+1.4*max(0.,above),h.z+burr.y));
      float lip=sheer*max(0.,-above)*(1.-smoothstep(.05,.45,h.z));
      shade=(1.-.8*open)*(1.-.45*fine)*(1.-.72*under*see)*(.82+.18*smoothstep(.05,.6,proud));
      shade*=1.+.45*lip*see;
      // Deep clefts and long ledges carry the headland from a distance.
      vec3 cleft=ottCut(q.x+.55*q.z,12.5,73.),bench=ottCut(q.y+2.*ottNoise(p*.05),7.5,89.);
      float deep=ottGap(min(cleft.y,cleft.z)/max(across.x,across.z),.2+1.15*ottHash(vec3(cleft.x+step(cleft.z,cleft.y),1.,9.)),px)
        *smoothstep(.2,.5,ottNoise(p*.09+31.));
      float brink=ottNoise(p*.11+17.);
      float shelf=sheer*(1.-smoothstep(.1,.5+1.3*brink,bench.z))*smoothstep(.34,.66,brink);
      float tread=sheer*(1.-smoothstep(.15,.7,bench.y))*smoothstep(.34,.66,brink);
      shade*=(1.-.80*deep)*(1.-.66*shelf)*(1.+.55*tread);
      // Faces turn their own way and are hollowed and knobbed within.
      vec3 tilt=vec3(ottHash(id+21.),ottHash(id+27.),ottHash(id+33.))-.5;
      facet=normalize(n+tilt*vec3(.95,.6,.95)*(.35+.65*see)
        +rag*vec3(1.3,.8,1.3)*(1.-smoothstep(.6,2.,px))+burr*.9*(1.-smoothstep(.12,.55,px))
        +(ottHash(vec3(cleft.x,5.,2.))-.5)*vec3(-.33,0.,.95));
      // Pink feldspar granite, greyer in broad patches, stained where water drains.
      vec3 tone=mix(vec3(.320,.240,.208),vec3(.250,.236,.226),smoothstep(.3,.72,.7*broad+.3*middle));
      tone*=.90+.20*ottHash(id+41.);
      tone*=.80+.40*ottNoise(p*1.15+rag*2.);
      float drain=ottNoise(vec3(p.x*.42,p.y*.055,p.z*.42));
      tone*=mix(1.,.62,smoothstep(.58,.76,drain+.2*(middle-.5))*sheer);
      tone*=.84+.32*middle;
      tone*=1.+(ottNoise(p*4.3)-.5)*.55*(1.-smoothstep(.06,.3,px));
      // The shore bands of this coast: rockweed, barnacles, then the black
      // lichen of the splash zone under clean stone.
      float level=tide+1.1*(ottNoise(p*vec3(.21,.3,.21))-.5)+.45*(ottNoise(p*1.3)-.5);
      float weed=1.-smoothstep(.55,.95,level);
      float barnacle=smoothstep(.6,.95,level)*(1.-smoothstep(1.35,1.75,level));
      float black=smoothstep(1.45,1.9,level)*(1.-smoothstep(2.7,3.9,level));
      tone=mix(tone,tone*.19,black);
      float shells=mix(.5,smoothstep(.36,.72,.62*ottNoise(p*4.7+rag*3.)+.38*ottNoise(p*11.3)),1.-smoothstep(.05,.25,px));
      tone=mix(tone,mix(vec3(.075,.066,.056),vec3(.225,.212,.185),shells),barnacle*.75);
      tone=mix(tone,vec3(.052,.043,.017)*(.45+1.1*ottNoise(p*vec3(2.3,1.1,2.3))),weed);
      // Spray keeps the foot of a wall dark.
      tone*=mix(.68,1.,smoothstep(2.,6.5,level));
      return tone;
    }
  `;
  if(acadia){
    // The Atlantic cuts nearly vertical faces into the granite. Read the one-
    // metre surveyed slopes in the fragment shader instead of interpolating
    // a coarse landward normal over the whole face as the eagle flies past.
    terrain.uniforms.coastalNormals={value:texture('acadia-coastal-normals.webp')};
    terrain.uniforms.coastalWall={value:texture('acadia-otter-granite.webp',true)};
    terrain.fragmentShader='uniform sampler2D coastalNormals,coastalWall;\n'+acadiaGranite+terrain.fragmentShader
      .replace('vec3 normal=normalize(norm);', `
        vec3 normal=normalize(norm);
        vec2 coastUv=(wp.xz-vec2(488.,94.))/vec2(1536.,2704.)+.5;
        vec3 measured=texture2D(coastalNormals,vec2(coastUv.x,1.-coastUv.y)).rgb;
        vec2 slope=measured.rg*2.-1.;
        vec3 ledgeNormal=normalize(vec3(slope.x,sqrt(max(.002,1.-dot(slope,slope))),slope.y));
        float coastEdge=min(min(coastUv.x,coastUv.y),min(1.-coastUv.x,1.-coastUv.y));
        float graniteShore=smoothstep(.001,.013,coastEdge)*(1.-smoothstep(40.,69.,wp.y));
        normal=normalize(mix(normal,ledgeNormal,.94*graniteShore));`)
      .replace('vec3 c=mix(photo,stoneColor,materialWeight);', `
        vec3 c=mix(photo,stoneColor,materialWeight);
        // Small mineral grains and fractured slabs project onto the exposed
        // rock in wall coordinates, including below the top-down photo lip.
        float exposed=graniteShore*(1.-smoothstep(.42,.89,normal.y))*(1.-smoothstep(1700.,3200.,d));
        float grain=lum(mix(texture2D(rockScan,b*.29).rgb,texture2D(rockScan,a*.29).rgb,axis));
        float ledges=clamp(.74+.27*(measured.b-.5)*2.+.34*(grain-.48)+.42*(cliff-.45),.33,1.35);
        vec3 granite=vec3(.44,.405,.385)*ledges;
        c=mix(c,granite,exposed*.90);`)
      .replace('/* canopy transmission */', `
        // Moonlit facets have weak ambient separation. Preserve joint shadows
        // in the cliff photograph without projecting treetop albedo down-wall.
        float bareRock=1.-smoothstep(.20,.71,max(veg,surveyedCover));
        float ledgeZone=exposed*(1.-smoothstep(.25,.85,surveyedCover));
        // Slab tops and walls need separate projections. A single horizontal
        // bearing drags one row of pixels down every shore face which turns away.
        float bench=graniteShore*bareRock*smoothstep(.21,.42,lum(photo))*
                    (1.-smoothstep(900.,2200.,d))*(1.-smoothstep(32.,48.,wp.y));
        float rockBlend=max(ledgeZone,bench*.83);
        // Below the storm line the shore is bare ledge, whatever a summer
        // picture shows there.
        float ottTide=wp.y-shoreLevel,ottPx=max(.002,length(fwidth(wp)));
        rockBlend=max(rockBlend,graniteShore*(1.-smoothstep(2.6,4.4,ottTide))*
          (1.-smoothstep(.25,.7,surveyedCover)));
        // no tree stands on a sheer face, whatever the overhead cover map smears down it
        rockBlend=max(rockBlend,graniteShore*(1.-smoothstep(.50,.80,min(ledgeNormal.y,normalize(norm).y)))*
          (1.-smoothstep(1700.,3200.,d)));
        float ottRock=rockBlend;
        if(rockBlend>.002){
          vec3 facet;float shade;
          vec3 base=normalize(mix(normalize(norm),ledgeNormal,.3+.7*smoothstep(.45,.9,ledgeNormal.y)));
          vec3 albedo=ottStone(wp,base,ottTide,ottPx,facet,shade);
          float sheer=1.-smoothstep(.45,.9,ledgeNormal.y);
          // Real granite grain inside each block. Every block reads its own
          // part of the field photograph, so no patch of wall repeats.
          vec3 w=pow(abs(ledgeNormal),vec3(5.));
          w/=max(.001,dot(w,vec3(1.)));
          vec2 slide=ottShift;
          float grain=0.;
          vec3 gx=dFdx(wp),gy=dFdy(wp);
          grain+=lum(textureGrad(coastalWall,wp.zy*vec2(.17,-.19)+slide,gx.zy*vec2(.17,-.19),gy.zy*vec2(.17,-.19)).rgb)*w.x;
          grain+=lum(textureGrad(coastalWall,wp.xz*.18+slide.yx,gx.xz*.18,gy.xz*.18).rgb)*w.y;
          grain+=lum(textureGrad(coastalWall,wp.xy*vec2(-.17,-.19)+slide,gx.xy*vec2(-.17,-.19),gy.xy*vec2(-.17,-.19)).rgb)*w.z;
          albedo*=mix(1.,clamp(grain/.49,.35,1.6),.5);
          // A low moon from the east-south-east and the whole night sky.
          float moonlit=max(0.,dot(facet,sun));
          vec3 skylight=vec3(.050,.055,.064)*(.55+.45*facet.y)*(.7+.3*skyView)*(1.-.22*sheer);
          vec3 stone=albedo*(skylight+vec3(.235,.238,.250)*moonlit)*shade;
          c=mix(c,stone,rockBlend*.97);
        }
        /* canopy transmission */`);
  }
  if(region==='milford'){
    terrain.uniforms.fallsOrtho={value:texture('milford-falls-ortho.webp')};
    terrain.fragmentShader='uniform sampler2D fallsOrtho;\n'+terrain.fragmentShader.replace('photo=mix(photo,vec3(lum(photo))',`// The 0.75 m LINZ image continues past the edge of the main atlas
      // at Bowen. Remove the white moving water frozen in the source photo;
      // the channel, spray and broken foam are independently animated geometry.
      vec2 fjordCenter=xz.x>0.?vec2(3200.,5615.):vec2(-835.,-788.);
      float fjordHalf=xz.x>0.?300.:220.;vec2 fjordUV=(xz-fjordCenter)/fjordHalf;
      float localCoverage=1.-smoothstep(.87,1.,max(abs(fjordUV.x),abs(fjordUV.y)));
      vec2 fjordPatch=vec2((.5+.5*fjordUV.x)*.5+(xz.x>0.?0.:.5),.5-.5*fjordUV.y);
      vec3 surveyedRock=texture2D(fallsOrtho,fjordPatch).rgb;
      vec2 lip=xz.x>0.?vec2(3311.,5580.):vec2(-810.,-843.);
      vec2 mouth=xz.x>0.?vec2(3078.,5629.):vec2(-845.,-737.);
      vec2 course=mouth-lip;float down=clamp(dot(xz-lip,course)/dot(course,course),0.,1.);
      float toCourse=length(xz-lip-course*down);
      float wetted=1.-smoothstep(17.,56.,toCourse);
      float bright=smoothstep(.43,.78,min(min(surveyedRock.r,surveyedRock.g),surveyedRock.b));
      float coldWater=smoothstep(.0,.12,surveyedRock.b-surveyedRock.r);
      float photographedFoam=wetted*max(bright,.67*coldWater);
      photo=mix(photo,surveyedRock,localCoverage);
      photo=mix(photo,vec3(lum(photo))`).replace('float dep=1.-exp(-d',`if(localCoverage>.002){
        float faceWet=1.-smoothstep(.49,.88,normal.y);
        float pore=clamp((cliff-.17)*1.36+(fissure-.16)*.50,0.,1.);
        vec3 gneiss=mix(vec3(.14,.19,.20),vec3(.43,.46,.45),pore);
        float chlorophyll=smoothstep(.018,.107,surveyedRock.g-surveyedRock.r*.93)*
                          smoothstep(.012,.12,surveyedRock.g-surveyedRock.b);
        // Keep canopy structure on forested shoulders; reveal the scanned
        // wet rock on vertical faces and in the scoured bed below the cataract.
        float rockShare=max(photographedFoam,.95*faceWet*(1.-chlorophyll*.14));
        vec3 bankFace=mix(surveyedRock,gneiss,rockShare);
        float surfaceTexture=.89+.23*clamp(.44*grit+.64*cliff,0.,1.);
        bankFace*=surfaceTexture*(1.-.20*wetted*faceWet);
        vec3 ambient=vec3(.68,.79,.86)*(.79+.28*max(.0,dot(relieved,normalize(vec3(.3,.85,.18))))),daylight=vec3(.70,.58,.41)*(.25+.75*sunlit)*max(0.,dot(sun,normal));
        c=mix(c,pow(max(bankFace,vec3(.005)),vec3(2.2))*(ambient+daylight),localCoverage);
      }
      float dep=1.-exp(-d`);
  }
  const meadowField=region==='yosemite'?window.readElCapitanField():null;
  if(region==='yosemite'){
    const closeRock=window.aerieCloseMaterial?.graniteReady?.() ? window.aerieCloseMaterial : null;
    const granite=texture('atlas-yosemite-cathedral.webp');
    granite.wrapS=granite.wrapT=THREE.MirroredRepeatWrapping;
    terrain.uniforms.cathedralGranite={value:granite};
    terrain.uniforms.westFace={value:texture('atlas-yosemite-tunnel-walls.webp')};
    terrain.uniforms.valleyCover={value:texture('yosemite-valley-cover.webp')};
    terrain.uniforms.meadowPlantField={value:texture('yosemite-meadow-sward.webp',true)};
    terrain.fragmentShader=`${window.aerieSierraMeadow||''}
      uniform sampler2D cathedralGranite,westFace,valleyCover,meadowPlantField;
      float elcapHash(vec3 i){vec3 q=fract(i*vec3(.1031,.1130,.0973));q+=dot(q,q.yzx+33.33);return fract((q.x+q.y)*q.z);}
      float elcapNoise(vec3 p){
        vec3 i=floor(p),f=p-i;f=f*f*(3.-2.*f);
        vec4 a=vec4(elcapHash(i),elcapHash(i+vec3(1,0,0)),elcapHash(i+vec3(0,1,0)),elcapHash(i+vec3(1,1,0)));
        vec4 b=vec4(elcapHash(i+vec3(0,0,1)),elcapHash(i+vec3(1,0,1)),elcapHash(i+vec3(0,1,1)),elcapHash(i+vec3(1,1,1)));
        vec4 k=mix(a,b,f.z);
        return mix(mix(k.x,k.y,f.x),mix(k.z,k.w,f.x),f.y);
      }
      // Reflectance of a photographed tone against clean granite. Contrast is
      // eased because the survey normals already shade the gullies.
      float elcapTone(float v,float mid){return clamp(mix(1.,pow(max(v,.001)/mid,1.5),.85),.24,1.40);}
      // Black water streaks fall straight down the face, in clusters.
      float elcapRuns(float across,float height,float foot){
        float wide=elcapNoise(vec3(across/19.,height/340.,.5));
        float thin=mix(.5,elcapNoise(vec3(across/5.7+9.,height/150.,4.5)),1.-smoothstep(2.,5.,foot));
        float zone=elcapNoise(vec3(across/105.,height/520.,8.5));
        return smoothstep(.53,.70,.64*wide+.36*thin)*smoothstep(.34,.62,zone);
      }
      // A thin line at each whole number of phase, kept as wide as a pixel and
      // weakened by as much, so that it never breaks into dots.
      float sierraLine(float phase,float width){
        float w=max(width,fwidth(phase)*.8);
        return (1.-smoothstep(w*.4,w*1.2,abs(fract(phase+.5)-.5)))*min(1.,1.5*width/w);
      }
      // Bare slabs and domes. The survey photograph holds only a few soft pixels
      // there, so the granite is laid out in metres: shells which spall parallel
      // to the dome, two sets of joints with brush rooted in them, water streaks
      // down the fall line, lichen, loose blocks and grain.
      vec3 sierraSlab(vec3 p,vec3 n,vec3 sun,float grain,float px){
        float steep=1.-n.y;
        float broad=elcapNoise(p/47.+5.1),mid=elcapNoise(p/vec3(13.,9.,13.)+2.3);
        float fine=mix(.5,elcapNoise(p/2.9+9.),1.-smoothstep(1.,2.6,px));
        float tone=(1.+.26*(broad-.5))*(1.+.22*(mid-.5))*(1.+.24*(fine-.5))*grain;
        vec3 tint=mix(vec3(.985,.995,1.015),vec3(1.07,.995,.90),smoothstep(.48,.72,elcapNoise(p/71.+41.)));
        // Exfoliation shells: a broken line of shade under each lip, the lip pale.
        float phase=p.y/8.5+2.1*(broad-.5)+.55*(mid-.5)+.009*p.x-.006*p.z;
        float fw=max(fwidth(phase),.012),lip=floor(phase+.5),off=phase-lip;
        float run=elcapNoise(vec3(p.x/29.,p.z/29.,lip*7.31));
        float edge=smoothstep(.33,.50,run)*(1.-smoothstep(.16,.40,fw))*smoothstep(.008,.05,steep);
        float under=smoothstep(-.30-fw,-.05,off)*(1.-smoothstep(-fw,fw,off));
        float over=smoothstep(-fw,fw,off)*(1.-smoothstep(.06,.34,off));
        tone*=1.+edge*(.28*over-.56*under)+.12*(elcapHash(vec3(floor(phase),3.,7.))-.5)*(1.-smoothstep(.16,.40,fw));
        // Joints run straight for a long way, and open only along parts of it.
        float j1=dot(p,vec3(.83,.10,.55))/21.+.55*(broad-.5)+.18*(mid-.5);
        float j2=dot(p,vec3(-.48,.06,.87))/34.+.70*(broad-.5)-.14*(mid-.5);
        float open1=smoothstep(.38,.58,elcapNoise(vec3(j2*1.9,floor(j1+.5)*5.7,3.)));
        float open2=smoothstep(.44,.62,elcapNoise(vec3(j1*1.3,floor(j2+.5)*5.7,8.)));
        float crack=max(sierraLine(j1,.026)*open1,.85*sierraLine(j2,.018)*open2);
        if(px<1.6)crack=max(crack,.6*(1.-smoothstep(.8,1.6,px))*sierraLine(dot(p,vec3(.94,.12,-.32))/5.3+1.9*(mid-.5),.035)
          *smoothstep(.56,.70,elcapNoise(p/11.+61.)));
        // Water carries black crust straight down the slope from seeps.
        float side=smoothstep(.32,.68,abs(n.x)/(abs(n.x)+abs(n.z)+.001));
        float wide=mix(elcapNoise(vec3(p.x/6.3,p.z/71.,7.5)),elcapNoise(vec3(p.z/6.3,p.x/71.,1.5)),side);
        float thin=mix(.5,mix(elcapNoise(vec3(p.x/2.1,p.z/29.,2.5)),elcapNoise(vec3(p.z/2.1,p.x/29.,9.5)),side),1.-smoothstep(.8,2.,px));
        float streak=smoothstep(.52,.70,.66*wide+.34*thin)*smoothstep(.36,.62,elcapNoise(p/63.+13.))*smoothstep(.03,.17,steep);
        float seen=1.-smoothstep(1.6,3.6,px);
        float crust=smoothstep(.60,.72,elcapNoise(p/vec3(4.3,3.4,4.3)+31.)+.34*(fine-.5)+.20*(mid-.5))*seen;
        float pale=smoothstep(.62,.76,elcapNoise(p/7.7+17.));
        vec3 stone=vec3(.385,.381,.369)*tint*tone*(1.+.15*pale);
        stone*=mix(vec3(1.),vec3(.36,.38,.41),streak*.9);
        stone*=mix(vec3(1.),vec3(.56,.58,.56),crust*.85);
        stone*=1.-.62*crack;
        // Grus and soil collect in the joints and behind the lips, and brush
        // takes root there.
        float root=max(sierraLine(j1,.085)*open1,.7*under*edge);
        float tuft=smoothstep(.52,.68,elcapNoise(p/2.2+77.)*.65+.35*mid)*(1.-smoothstep(2.,4.,px));
        float soil=smoothstep(.66,.80,elcapNoise(p/17.+53.)+.25*(fine-.5))*(1.-smoothstep(.10,.30,steep));
        stone=mix(stone,vec3(.150,.126,.090)*(.6+.8*fine),.7*soil);
        stone=mix(stone,vec3(.040,.058,.030)*(.5+fine),max(root,.75*soil)*tuft*.9);
        // Loose blocks left by the ice, each with a lit crown and a shaded foot.
        if(px<2.6){
          vec2 cell=floor(p.xz/8.);
          if(elcapHash(vec3(cell,4.))>.70){
            vec2 q=p.xz-(cell+.22+.56*vec2(elcapHash(vec3(cell,5.)),elcapHash(vec3(cell,6.))))*8.;
            float r=.45+1.1*elcapHash(vec3(cell,9.))*elcapHash(vec3(cell,2.)),soft=max(.12,px*.6);
            vec2 toSun=sun.xz/max(.001,length(sun.xz));
            float body=1.-smoothstep(r-soft,r+soft,length(q*(1.+.5*(mid-.5))));
            float foot=(1.-smoothstep(r*.9-soft,r*1.25+soft,length(q+toSun*r*.6)))*(1.-body);
            float show=(1.-smoothstep(1.5,2.6,px))*smoothstep(.0,.04,.34-steep);
            stone*=1.-.52*foot*show;
            stone=mix(stone,vec3(.44,.43,.41)*(.80+.45*clamp(dot(q,toSun)/r*.5+.5,0.,1.))*(.85+.3*fine),body*show);
          }
        }
        return stone;
      }
`+terrain.fragmentShader.replace(
      '/* exposed field geology */',`
        // Oblique field photographs restore the cliff-scale joints which a
        // downward-looking orthophoto cannot capture on a near-vertical wall.
        float fold=wp.y*.00138+.025*sin(wp.z*.004+wp.x*.0017);
        vec2 slabX=vec2(wp.z*.00157+.031*sin(wp.x*.003),fold);
        vec2 slabZ=vec2(wp.x*.00164+.036*sin(wp.z*.0023),fold+.32);
        float joints=mix(texture2D(cathedralGranite,slabZ).r,texture2D(cathedralGranite,slabX).r,axis);
        float cathedral=1.-smoothstep(800.,2150.,length(wp.xz-vec2(-875.,1953.)));
        vec3 graniteColor=vec3(.99,.987,.972)*(joints*.82+.095)*(.83+.55*cliff);
        vec4 riparianSurvey=texture2D(valleyCover,photoUv);
        vec3 unitCover=riparianSurvey.rgb;
        float bare=1.-smoothstep(.30,.70,veg);
        float exposed=face*bare*smoothstep(1193.,1315.,wp.y);
        // The dark mineral seams sit between broad slabs, with pale, fresh
        // broken edges resolving only as the bird approaches.
        // Blend the photographed values from each projection. Interpolating
        // their kilometre-offset UVs before lookup folds closely spaced
        // contour-like strains down a curved Cathedral Rocks face.
        float flake=mix(texture2D(cathedralGranite,slabZ*3.51+vec2(.24,.17)).r,
                        texture2D(cathedralGranite,slabX*3.51+vec2(.24,.17)).r,axis);
        graniteColor=vec3(.99,.972,.949)*(.18+.84*joints)*(.69+.48*flake+.22*cliff);
        lithology=mix(lithology,graniteColor,exposed*(.55+.37*cathedral));
        // Calibrated against the west-buttress skyline in the Tunnel View
        // photograph. The surface is sampled in world space as the eagle banks.
        vec3 ray=wp-vec3(-4650.,1345.66,1795.);
        vec2 forward=vec2(.94148,-.33710);
        float along=dot(ray.xz,forward),horizontal=length(ray.xz);
        float t=dot(ray.xz,vec2(-forward.y,forward.x))/max(along,1.);
        float tanAltitude=ray.y/max(horizontal,1.);
        vec2 projection=vec2(.5+3.0464*t,.5+4.0619*(tanAltitude*along/horizontal-.123576)/(1.+tanAltitude*.123576));
        vec4 cliffImage=texture2D(westFace,clamp(projection,0.,1.)*vec2(.625,1.));
        float inner=step(0.,min(projection.x,projection.y))*step(max(projection.x,projection.y),1.);
        float local=1.-smoothstep(1250.,1820.,length(wp.xz-vec2(-1100.,-120.)));
        float visible=smoothstep(.01,.26,dot(normal,normalize(-ray)))*local*inner*exposed;
        lithology=mix(lithology,cliffImage.rgb*(1.01+.20*(cliff-.45)),cliffImage.a*visible);
        // NPS/C. Jacoby's Tunnel View provides a second, much wider oblique
        // record of the Cathedral and Bridalveil side walls. The alpha value
        // stores its nearest surveyed rock depth. Geometry behind that first
        // visible face cannot inherit the foreground spur's photographic mark.
        vec3 valleyRay=wp-vec3(-4628.,1338.978,1787.);
        float valleyDepth=dot(valleyRay,vec3(.987007,.144950,-.069329));
        vec2 fieldRay=vec2(dot(valleyRay,vec3(.076185,-.042292,.996196)),
                          dot(valleyRay,vec3(-.141467,.988535,.052785)))/max(1.,valleyDepth);
        vec2 fieldFilm=vec2(.5)+vec2(.805838,1.43260)*fieldRay*(1.+.0154145*dot(fieldRay,fieldRay));
        vec4 fieldWall=texture2D(westFace,vec2(.625,.55)+vec2(.375,.45)*clamp(fieldFilm,.0002,.9998));
        float filmEdge=min(min(fieldFilm.x,fieldFilm.y),min(1.-fieldFilm.x,1.-fieldFilm.y));
        float recordedDepth=1500.*exp(2.590267*(fieldWall.a-.10)/.86);
        float mismatch=abs(recordedDepth-valleyDepth)/max(55.,.026*valleyDepth);
        float registeredWall=(1.-smoothstep(.45,2.9,mismatch))*smoothstep(.085,.115,fieldWall.a)
                  *smoothstep(.0,.010,filmEdge)*smoothstep(.04,.28,dot(normal,normalize(-valleyRay)));
        registeredWall*=smoothstep(.13,.52,1.-normal.y)*(1.-smoothstep(.32,.80,veg));
        // Original El Capitan already has its closer buttress record. Extend
        // that view onto adjacent outcrops while preserving its named seams.
        registeredWall*=1.-.80*cliffImage.a*visible;
        vec3 closeMineral=fieldWall.rgb*(.91+.25*cliff+.18*(grit-.45));
        lithology=mix(lithology,closeMineral,.95*registeredWall);
        materialWeight=max(materialWeight,.93*registeredWall);

      `);
    if(closeRock){
      terrain.uniforms.closeRock={value:closeRock.graniteTexture(THREE)};
      terrain.fragmentShader=closeRock.shader+terrain.fragmentShader.replace(
        'void main(){','void main(){vec3 rockDx=dFdx(wp),rockDy=dFdy(wp);');
    }
    terrain.fragmentShader=terrain.fragmentShader.replace('/* canopy transmission */',`
      // Re-light the surveyed oblique photographs with the same western sun
      // that casts the valley's shadows. Preserve crack contrast in shade.
      float wallMask=exposed*(1.-smoothstep(4800.,16000.,d));
      float domeTone=1.,domeShot=0.;
      wallMask=max(wallMask,registeredWall*.97);
      if(wp.x>6800.&&wp.x<9352.&&wp.z>-2856.&&wp.z<-400.){
        // NPS historic plate RL_00603, from Glacier Point, records the two
        // exposed sides of Half Dome. Reproject the single dry-rock patch.
        vec3 domeRay=wp-vec3(4460.,2184.52173,515.);
        float domeDepth=dot(domeRay,vec3(.925089,-.040974,-.377534));
        vec2 slopeOnFilm=vec2(dot(domeRay,vec3(.379319,.052292,.923787)),
                             dot(domeRay,vec3(.018109,.997791,-.063917)))/max(1.,domeDepth);
        vec2 film=vec2(571.,800.)+vec2(3201.7508,-3201.7508)*slopeOnFilm*(1.+.0260584*dot(slopeOnFilm,slopeOnFilm));
        vec2 crop=(film-vec2(234.,235.))/vec2(716.,612.);
        float border=min(min(crop.x,crop.y),min(1.-crop.x,1.-crop.y));
        vec2 filmPos=(vec2(2560.5,896.5)+vec2(715.,611.)*clamp(crop,0.,1.))/vec2(4096.,1920.);
        vec4 visor=texture2D(westFace,vec2(filmPos.x,1.-filmPos.y));
        float tracedDepth=3200.*exp(.46609*(visor.a-.12)/.82);
        float shape=(1.-smoothstep(25.,105.,abs(tracedDepth-domeDepth)))
              *smoothstep(.10,.13,visor.a)*smoothstep(0.,.007,border)*smoothstep(.025,.27,dot(normal,normalize(-domeRay)));
        domeTone=elcapTone(lum(visor.rgb),.53);domeShot=shape*.98;
        wallMask=max(wallMask,shape*.985);
      }
      ${closeRock?`
      RockDetail detail=RockDetail(vec3(0.),0.,.78,0.);
      if(exposed>.03&&d<24.)detail=closeRockDetail(wp,rockDx,rockDy,normal,d,0.);
      `:''}
      // Granite has no beds and does not flow like wax: pale grey sheets, crisp
      // joints and dark water streaks, lit as one diffuse surface.
      float wallFoot=length(fwidth(wp));
      float sideX=smoothstep(.30,.70,axis);
      // Two sheets of wall photograph at unrelated sizes, chosen in irregular
      // patches, so that no stretch of wall repeats another.
      float sheetA=mix(texture2D(cathedralGranite,wp.xy/vec2(281.,367.)+vec2(.57,.09)).r,
                       texture2D(cathedralGranite,wp.zy/vec2(263.,352.)+vec2(.13,.41)).r,sideX);
      float sheetB=mix(texture2D(cathedralGranite,wp.xy/vec2(431.,587.)+vec2(.29,.67)).r,
                       texture2D(cathedralGranite,wp.zy/vec2(419.,541.)+vec2(.71,.23)).r,sideX);
      // Bare slabs and domes are the same stone as the walls below them.
      float slabs=smoothstep(.06,.40,1.-normal.y)*(1.-.9*smoothstep(.20,.60,veg))
                 *smoothstep(1193.,1315.,wp.y)*(1.-smoothstep(4400.,6800.,wp.x))
                 *(1.-smoothstep(5400.,9600.,d));
      float rockWeight=max(wallMask,slabs);
      if(rockWeight>.002){
        float sheetPick=smoothstep(.40,.60,elcapNoise(wp/vec3(170.,240.,170.)+3.1));
        float tone=elcapTone(mix(sheetA,sheetB,sheetPick),.64);
        // Where the registered photographs see this face, they decide its tone.
        tone=mix(tone,elcapTone(lum(closeMineral),.52),registeredWall*.98);
        tone=mix(tone,elcapTone(lum(cliffImage.rgb),.49),visible*cliffImage.a);
        tone=mix(tone,domeTone,domeShot);
        float shot=max(domeShot,max(registeredWall,visible*cliffImage.a));
        if(exposed>.03&&d<200.){
          // Named granite was photographed vertically from afar. Scale the
          // jointed rock scan independently to restore the meter-scale fractures.
          float nearJoints=lum(mix(texture2D(rockScan,wp.xy*.082+warp*.064).rgb,
                                  texture2D(rockScan,wp.zy*.088+warp*.075).rgb,axis));
          float seams=clamp(.78+.61*cliff+.42*(nearJoints-.47),.55,1.25);
          tone*=mix(1.,seams,1.-smoothstep(36.,200.,d));
          ${closeRock?'tone*=1.+detail.visibility*(.69*detail.pigment-.036);':`
          if(d<18.){
            // NPS/G. Stock's granite specimen uses a penny for scale. Sample
            // its fine crystals only at the distances where they can resolve.
            vec2 tiled=vec2(.173,.189);
            vec2 uv1=(vec2(3316.5,900.5)+vec2(335.,367.)*fract(wp.xy/tiled))/vec2(4096.,1920.);
            vec2 uv2=(vec2(3316.5,900.5)+vec2(335.,367.)*fract(wp.zy/tiled))/vec2(4096.,1920.);
            float crystal=lum(mix(texture2D(westFace,vec2(uv1.x,1.-uv1.y)).rgb,
                                  texture2D(westFace,vec2(uv2.x,1.-uv2.y)).rgb,axis));
            tone*=1.+(crystal-.72)*(.51*(1.-smoothstep(3.,18.,d)));
          }
          `}
        }
        tone*=.87+.26*elcapNoise(wp/vec3(140.,200.,140.)+7.7);
        // Upright joints and exfoliation arches, broad enough to be seen from
        // across the valley; a shaded wall showed only soft photograph.
        float jointed=smoothstep(.26,.50,1.-normal.y)*(1.-.65*shot)*(1.-smoothstep(2200.,4200.,d));
        if(jointed>.01){
          float bend=elcapNoise(wp/vec3(90.,130.,90.)+2.1)-.5,kink=elcapNoise(wp/vec3(23.,37.,23.)+6.4)-.5;
          float up1=dot(wp.xz,vec2(.86,.51))/29.+1.5*bend+.40*kink;
          float up2=dot(wp.xz,vec2(-.47,.88))/43.+1.8*bend-.35*kink;
          float arch=wp.y/36.+2.4*bend+.55*kink+.004*(wp.x-wp.z);
          float open1=smoothstep(.38,.60,elcapNoise(vec3(floor(up1+.5)*5.3,wp.y/70.,2.)));
          float open2=smoothstep(.44,.64,elcapNoise(vec3(floor(up2+.5)*5.3,wp.y/110.,9.)));
          float lip=floor(arch+.5),off=arch-lip,fw=max(fwidth(arch),.012);
          float run=smoothstep(.40,.58,elcapNoise(vec3(wp.x/71.,wp.z/71.,lip*7.1)))*(1.-smoothstep(.12,.30,fw));
          float under=smoothstep(-.17-fw,-.03,off)*(1.-smoothstep(-fw,fw,off));
          float over=smoothstep(-fw,fw,off)*(1.-smoothstep(.04,.22,off));
          float crack=max(sierraLine(up1,.030)*open1,.8*sierraLine(up2,.022)*open2);
          float speck=mix(.5,elcapNoise(wp/4.6+3.3),1.-smoothstep(1.8,4.,wallFoot*.7));
          tone*=mix(1.,(1.-.52*crack)*(1.+run*(.24*over-.52*under))*(.84+.32*speck),jointed);
        }
        float streak=mix(elcapRuns(wp.x,wp.y,wallFoot),elcapRuns(wp.z+511.,wp.y,wallFoot),sideX);
        streak*=(.55+.45*smoothstep(1400.,1900.,wp.y))*(1.-.45*shot)*smoothstep(.20,.55,1.-normal.y);
        float iron=smoothstep(.52,.74,elcapNoise(vec3(wp.x,wp.y*.5,wp.z)/76.+11.3));
        vec3 albedo=vec3(.300,.298,.292)*mix(vec3(1.),vec3(1.09,.985,.85),iron*.75)
                   *tone*mix(vec3(1.),vec3(.22,.235,.25),streak);
        float convex=clamp(.86+.42*relief,.63,1.18);
        vec3 sunColour=vec3(1.30,1.17,.99);
        vec3 wallLight=vec3(.64,.74,.93)*(.40+.24*skyView+.10*max(relieved.y,0.))
                      +sunColour*sunlit*(.04+.98*incidence);
        ${closeRock?`
        if(detail.visibility>.001){
          vec3 finalNormal=closeRockNormal(relieved,detail,detail.visibility);
          float faceChange=max(0.,dot(sun,finalNormal))-incidence;
          float shimmer=closeRockSheen(finalNormal,sun,normalize(cameraPosition-wp),detail.rough);
          wallLight+=sunColour*sunlit*(faceChange+detail.visibility*shimmer);
        }
        `:''}
        vec3 stone=albedo*wallLight*convex;
        // A soft highlight rolloff preserves texture on pale sun-facing stone.
        float bright=max(stone.r,max(stone.g,stone.b));
        stone/=1.+.85*max(0.,bright-.62);
        c=mix(c,stone,rockWeight);
      }
      // Pale, open ground off the valley floor is bare granite. Sheer walls
      // keep the stone above.
      float slabBare=(1.-smoothstep(.14,.46,surveyedCover))*(1.-smoothstep(.14,.46,veg))
                    *smoothstep(.27,.43,lum(photo))*smoothstep(1198.,1240.,wp.y)
                    *max(smoothstep(.02,.09,1.-normal.y),smoothstep(1245.,1300.,wp.y))
                    *(1.-smoothstep(.48,.72,1.-normal.y))*(1.-smoothstep(4400.,6800.,wp.x))
                    *(1.-smoothstep(2600.,5200.,d));
      if(slabBare>.003){
        // A road or a ditch is pale too, but narrow. Granite stays pale and
        // treeless some thirty metres round about.
        float open_=0.;
        for(int i=0;i<6;i++){
          vec2 away=30.*vec2(cos(1.0472*float(i)+.35),sin(1.0472*float(i)+.35))/(2.*halfMap);
          vec3 beside=textureLod(aerial,photoUv+vec2(away.x,-away.y),1.).rgb;
          open_+=smoothstep(.27,.43,lum(beside))
                *(1.-smoothstep(.14,.46,smoothstep(.0,.075,beside.g-.94*beside.r)*smoothstep(.0,.055,beside.g-beside.b)));
        }
        slabBare*=smoothstep(2.7,4.5,open_);
        // Photographed joints and grain, as a ratio to their own mean.
        float near_=lum(texture2D(rockScan,wp.xz*.071+.31).rgb),far_=lum(texture2D(rockScan,wp.zx*.0153+.67).rgb);
        float mean=max(.05,lum(textureLod(rockScan,vec2(.5),12.).rgb));
        float grain=clamp(1.+.38*(near_/mean-1.)+.26*(far_/mean-1.),.66,1.34);
        float px=max(length(dFdx(wp)),length(dFdy(wp)));
        float foot=min(px,wallFoot*.75);
        vec3 slab=sierraSlab(wp,normal,sun,grain,foot);
        // Under open sky shaded granite reads pale blue grey, never black.
        vec3 slabLight=vec3(.69,.76,.90)*(.52+.20*skyView+.14*normal.y)
                      +vec3(1.08,.97,.82)*sunlit*(.04+.98*max(0.,dot(normal,sun)));
        slab*=slabLight;
        slab/=1.+.85*max(0.,max(slab.r,max(slab.g,slab.b))-.62);
        c=mix(c,slab,slabBare*mix(.72,.97,smoothstep(8.,45.,d)));
      }
      // Sedges follow the floodplain, cottonwood/willow strips follow mapped
      // watercourses and dry summer meadow grasses pick up grazing sunlight.
      float floodplain=smoothstep(.89,.999,normal.y)*(1.-smoothstep(1260.,1325.,wp.y));
      bool withinMeadow=xz.x>-1520.&&xz.x< -480.&&xz.y>800.&&xz.y<1360.;
      vec2 meadowPlants=withinMeadow?texture2D(meadowPlantField,(xz-vec2(-1520.,800.))/vec2(1040.,560.)).rg:vec2(0.);
      float grass=max(unitCover.r,meadowPlants.r)*floodplain;
      vec3 dry=vec3(.57,.50,.29)*(.79+.40*lum(photo)+.19*(lum(soilCapture(sod,xz*.44,6.).rgb)-.37));
      dry=mix(dry,vec3(.29,.39,.22)*(.87+.30*lum(photo)),unitCover.g);
      c=mix(c,pow(dry,vec3(2.18))*(ambient+direct),grass*.78);
      // Mapped wet-meadow ground is a continuous stand of fine leaves. Preserve
      // the August NAIP pattern of bronze swales and greener moist strips; the
      // basin's large dry mineral clasts should not shine through a dense sward.
      if(meadowPlants.r>.23){
        float stand=smoothstep(.23,.79,meadowPlants.r)*floodplain;
        float moisture=smoothstep(.07,.80,meadowPlants.g);
        vec3 straw=mix(vec3(.714,.609,.404),vec3(.413,.506,.301),moisture);
        float pattern=clamp(.72+.52*lum(photo),.77,1.13);
        // The same sampler carries the registered meadow stand in RG and
        // the two-metre dry-grass specimen in BA. Windrows break up the
        // repeating ground at a scale that survives a low flight.
        vec2 axis=vec2(.91*xz.x+.42*xz.y,-.42*xz.x+.91*xz.y);
        vec2 settle=axis+vec2(.22*sin(axis.y*.20)+.33*sin(axis.y*.079),.31*cos(axis.x*.11));
        vec2 dryMat=texture2D(meadowPlantField,settle*.50).ba;
        vec2 drift=mat2(.762,.648,-.648,.762)*settle;
        vec2 laid=texture2D(meadowPlantField,drift*.113+.28*sin(drift.yx*.069)).ba;
        float scratch=dryMat.x-.51,nap=(dryMat.y-.525)*1.7;
        float fleck=laid.x-.51;
        vec3 sward=straw*pattern*clamp(1.+.98*scratch+.59*fleck,.54,1.40);
        float crownOcclusion=0. /* meadow tree shade */;
        vec3 skylight=ambient*(1.08+.22*nap);
        vec3 sidelight=direct*(1.-.61*crownOcclusion)*clamp(1.+.82*nap,.5,1.46);
        c=mix(c,pow(sward,vec3(2.06))*(skylight+sidelight),stand*.97);
      }
      // The open valley floor: the same tone patches, clumps and trails as the
      // ground close under the eagle.
      ${window.aerieSierraMeadow?`{
        float bare=floodplain*max(smoothstep(.06,.45,grass),.8*smoothstep(.12,.55,unitCover.g));
        if(bare>.01){
          vec4 field=aerieSierraMeadow(wp.xz,normalize(sun.xz+vec2(1.e-4,0.)),
            max(length(dFdx(wp.xz)),length(dFdy(wp.xz))),unitCover.g);
          vec3 sward=mix(field.rgb,vec3(.455,.510,.430),field.a*.94)*clamp(.80+.55*lum(photo),.82,1.14);
          c=mix(c,pow(sward,vec3(2.18))*(ambient+direct),bare*.90);
        }
      }`:''}
      // Relative to the measured wet line, newly exposed bars are coarser
      // and paler than the organic floor immediately under alder and willow.
      float nearBank=(1.-smoothstep(.71,.98,riparianSurvey.a))*floodplain;
      // The river draws its own gravel, on the inside of its bends. Beside it
      // the valley floor is damp and dark under willow and sedge, never one
      // pale rim.
      ${window.aerieSierraMeadow?`c*=mix(vec3(1.),vec3(.50,.60,.50),nearBank*(.35+.65*smoothstep(.35,.65,aerieMN(wp.xz/17.)+.4*(aerieMN(wp.xz/4.)-.5))));
      nearBank=0.;`:''}
      if(nearBank>.008){
        vec2 p=wp.xz;
        vec4 stones=soilCapture(sod,p*.49+.10*sin(p.yx*.022),3.);
        vec4 fines=soilCapture(sod,mat2(.90,.44,-.44,.90)*p*.21,7.);
        float bar=smoothstep(.29,.48,riparianSurvey.a)*(1.-smoothstep(.55,.78,riparianSurvey.a));
        float dryBack=smoothstep(.34,.64,riparianSurvey.a);
        vec3 mineral=mix(fines.rgb,stones.rgb,.42+.49*bar);
        float l=lum(mineral);
        mineral=mix(mineral,l*vec3(1.08,1.04,.938),.44);
        mineral*=mix(.63,1.10,dryBack)*(.94+.18*stones.a);
        float foliage=smoothstep(.026,.16,photo.g-(photo.r*.82+photo.b*.18));
        c=mix(c,pow(mineral,vec3(2.14))*(ambient+direct),nearBank*(1.-.64*foliage)*(.92-.24*smoothstep(310.,1900.,d)));
      }
      /* canopy transmission */`).replace('gl_FragColor=vec4(mix(c,aerialHaze,',
      // The sun is already off this ground where it lies in shade, so the
      // ridge shadow drawn afterwards must not take the sky light as well.
      `
#ifdef AERIE_ROCK
        aerieSkyShade=max(aerieSkyShade,max(slabBare,.8*(1.-sunlit)));
#endif
        gl_FragColor=vec4(mix(c,aerialHaze,`);
  }
  if(region==='yosemite')window.shadeYosemiteCreekBed(terrain,texture);
  if(dixville){
    terrain.uniforms.notchStone={value:texture('dixville-schist.webp',true)};
    terrain.uniforms.brookKnots={value:window.dixvilleBrooks.flatMap(b=>[...b.upstream.slice(0,-1),...b.rail,...b.downstream.slice(1)].map(([x,z])=>new THREE.Vector2(x,z)))};
    terrain.fragmentShader='uniform vec2 brookKnots[46];\n'+terrain.fragmentShader;
    terrain.uniforms.autumnFloor={value:texture('dixville-autumn-floor.webp',true)};
    terrain.uniforms.floorRelief={value:texture('dixville-floor-relief.webp',true)};
    terrain.uniforms.ridgeLight={value:texture('dixville-ridge-light.webp')};
    // The wider landscape layer reads notchKeep, so its smeared top-down
    // picture does not cover the faces drawn here.
    terrain.fragmentShader='\n#define NOTCH_ROCK\nfloat notchKeep=0.;\nuniform sampler2D notchStone,autumnFloor,floorRelief,ridgeLight;\n'+terrain.fragmentShader.replace('float green=smoothstep', `
      // At walking height, light falls across the curled leaves and into the
      // gaps between them. Blend two scan orientations across irregular patches.
      float leafCover=smoothstep(.13,.63,dense)*smoothstep(.59,.86,normal.y);
      if(leafCover>.005 && d<175.){
        vec2 uv,uvB;float litterMix;fieldCoordinates(xz,uv,uvB,litterMix);
        uv=uv*.71+vec2(.21,.12);uvB=uvB*.71+vec2(.21,.12);
        vec4 litter=mix(texture2D(autumnFloor,uv),texture2D(autumnFloor,uvB),litterMix);
        // World-space height gradients light the curled leaves consistently
        // regardless of which scan orientation takes over at a patch edge.
        float measured=mix(texture2D(floorRelief,uv).b,texture2D(floorRelief,uvB).b,litterMix)*.35+.65*litter.a;
        vec3 dx=dFdx(wp),dy=dFdy(wp),u=cross(dy,normal),v=cross(normal,dx);
        float area=dot(dx,u);
        vec3 grad=(dFdx(measured)*u+dFdy(measured)*v)*sign(area)/max(.00001,abs(area));
        vec3 raised=normalize(normal-.037*grad);
        float highlights=clamp(1.+.83*(dot(raised,sun)-dot(normal,sun)),.68,1.34);
        float litterBed=.37+.45*fieldGrain(xz*.071+vec2(.29,.83));
        c=mix(c,litter.rgb*highlights*(.73+.43*litter.a),leafCover*(1.-smoothstep(45.,175.,d))*litterBed);
      }
      float mountainShade=texture2D(ridgeLight,vec2(xz.x,-xz.y)/farSpan+.5).r;
      float backRange=smoothstep(halfMap*.78,halfMap*1.13,extent);
      c*=mix(1.,clamp(.62+mountainShade*.83,.72,1.34),backRange*.94);
      // Registered slope, convexity and exposed stone mapped from 3DEP and NAIP.
      vec2 cragUV=vec2(xz.x-150.,350.-xz.y)/768.+.5;
      float inCrags=1.-smoothstep(.476,.5,max(abs(cragUV.x-.5),abs(cragUV.y-.5)));
      vec2 scarpData=texture2D(ridgeLight,clamp(cragUV,0.,1.)).gb;
      vec3 site=vec3(scarpData,clamp(.5+3.*(photo.r-photo.g),.1,.91));
      float exposed=site.r*inCrags;
      // Foliation descends diagonally through the flutes. Let the longer
      // upright ribs read as single faces across many metres of smaller joints.
      vec3 rockPosition=wp-vec3(98.,700.,370.);
      vec2 faceX=vec2(rockPosition.z,rockPosition.y+.26*rockPosition.z);
      vec2 faceZ=vec2(rockPosition.x,rockPosition.y-.22*rockPosition.x);
      float faceBlend=smoothstep(.12,.90,axis);
      vec2 top=mat2(.86,-.51,.51,.86)*rockPosition.xz;
      float cap=smoothstep(.65,.93,normal.y);
      vec4 fineX=texture2D(notchStone,faceX*vec2(.22,.18)+.027*warp);
      vec4 fineZ=texture2D(notchStone,faceZ*vec2(.22,.18)-.032*warp+.34);
      vec4 rockFine=mix(mix(fineZ,fineX,faceBlend),texture2D(notchStone,top*.23),cap);
      vec4 longX=texture2D(notchStone,faceX*vec2(.067,.039)+.07*warp);
      vec4 longZ=texture2D(notchStone,faceZ*vec2(.074,.043)-.06*warp+.35);
      vec4 rockLarge=mix(mix(longZ,longX,faceBlend),texture2D(notchStone,top*.081+.17),cap);
      vec3 scarp=mix(rockLarge.rgb,rockFine.rgb,.40)*(.66+.30*rockLarge.a+.11*rockFine.a);
      float ribLight=clamp(.62+.65*site.g+.25*(rockLarge.a-.55),.54,1.1);
      vec3 mineral=mix(vec3(.84,.80,.75),vec3(.96,.91,.81),site.b*.63);
      c=mix(c,scarp*mineral*ribLight,exposed*.99);
      // The notch is schist that splits along near-upright foliation. Seams,
      // rust, lichen and shrubs on the shelves break its faces at every range.
      float cragRibs=0.;
      float steepRock=clamp(max(exposed,rockFace*.9)*smoothstep(.12,.45,1.-normal.y),0.,1.);
      if(steepRock>.01){
        vec2 wall=mix(faceZ,faceX,faceBlend);
        wall.x+=3.4*(fieldGrain(wall*.085)-.5)+1.1*(fieldGrain(wall*.31+4.)-.5);
        float px=max(length(fwidth(wall)),.02);
        float fin=fieldGrain(vec2(wall.x*.21,wall.y*.030));
        float leafed=mix(.5,fieldGrain(vec2(wall.x*.74,wall.y*.095)+7.),1.-smoothstep(.6,1.6,px));
        float seam=(1.-smoothstep(.015,.045+px*.10,abs(fin-.5)))*(1.-smoothstep(1.8,4.5,px));
        float hair=(1.-smoothstep(.015,.055+px*.25,abs(leafed-.5)))*(1.-smoothstep(.5,1.3,px));
        float shelf=fieldGrain(vec2(wall.x*.052,wall.y*.20)+3.);
        float undercut=smoothstep(.56,.62,shelf)*(1.-smoothstep(.65,.74,shelf));
        cragRibs=(fin-.5)*1.5+(leafed-.5)*.45;
        vec3 stone=c*(.70+.52*fin+.34*(leafed-.5)-.44*seam-.28*hair-.26*undercut);
        float rust=smoothstep(.53,.76,fieldGrain(wall*vec2(.072,.031)+11.));
        stone=mix(stone,stone*vec3(1.30,.91,.62),rust*.85);
        float lichen=smoothstep(.56,.74,fieldGrain(wall*.37+23.))*smoothstep(.42,.62,fieldGrain(wall*.047+5.));
        stone=mix(stone,vec3(.47,.49,.41)*(.72+.56*leafed),lichen*.55);
        float root=fieldGrain(vec2(wall.x*.064,wall.y*.150)+31.)+.46*(fieldGrain(wall*vec2(.47,.66)+5.)-.5)
          +.24*(fieldGrain(wall*1.8)-.5)*(1.-smoothstep(.25,.8,px));
        float shrub=smoothstep(.60,.65+min(.12,.05*px),root);
        float kind=fieldGrain(wall*.19+47.);
        vec3 frond=mix(vec3(.118,.150,.085),vec3(.40,.29,.075),smoothstep(.50,.60,kind));
        frond=mix(frond,vec3(.37,.13,.055),smoothstep(.69,.77,kind));
        frond*=.55+.90*mix(.5,fieldGrain(wall*2.4+9.),1.-smoothstep(.2,.7,px));
        stone=mix(stone*vec3(1.05,.97,.87),frond,shrub);
        c=mix(c,stone,steepRock);
        notchKeep=steepRock;
      }
      // Relight the scanned fractures in world space. Derivatives keep their
      // tilt continuous on both sides of the texture projection seam.
      float depth=(rockLarge.a-.5)*1.36+(rockFine.a-.5)*.17+cragRibs;
      vec3 edgeU=dFdx(wp),edgeV=dFdy(wp);
      vec3 basisU=cross(edgeV,normal),basisV=cross(normal,edgeU);
      float signedArea=dot(edgeU,basisU);
      vec3 grad=(dFdx(depth)*basisU+dFdy(depth)*basisV)*sign(signedArea)/max(.0001,abs(signedArea));
      vec3 schistNormal=normalize(normal-grad/max(1.,length(grad)*.88));
      relieved=normalize(mix(relieved,schistNormal,exposed));
      incidence=max(0.,dot(relieved,sun));
      if(d<310.&&(length(xz-brookKnots[11])<105.||length(xz-brookKnots[34])<105.)){
        float brookD=100.,halfBed=1.4;
        for(int j=0;j<45;j++){
          if(j==22)continue;
          vec2 a=brookKnots[j],edge=brookKnots[j+1]-a;
          float distanceTo=length(xz-a-edge*clamp(dot(xz-a,edge)/max(.01,dot(edge,edge)),0.,1.));
          if(distanceTo<brookD){brookD=distanceTo;halfBed=j<22?1.4:2.05;}
        }
        float damp=1.-smoothstep(halfBed-.4,halfBed+3.2,brookD);
        vec3 gravel=texture2D(bankMaterial,mat2(.91,-.42,.42,.91)*xz*.68).rgb;
        gravel=mix(gravel,texture2D(bankMaterial,xz*.27+.35).rgb,.26);
        float ledge=1.-smoothstep(.55,.94,normal.y);
        vec3 bank=mix(gravel,scarp,ledge*.86);
        vec3 wetBank=bank*mix(vec3(.83,.83,.79),vec3(.43,.49,.51),damp);
        float soil=1.-smoothstep(halfBed+3.,halfBed+9.+rockLarge.a*4.,brookD);
        c=mix(c,wetBank,soil*(1.-smoothstep(215.,310.,d))*.96);
      }
      float green=smoothstep`);
    // Fresh joints and dark seams interrupt the thin forest soil on the steep notch walls.
    terrain.fragmentShader=terrain.fragmentShader.replace('/* exposed field geology */', `
      vec2 notch=(xz-vec2(165.,300.))/vec2(970.,420.);
      float rockFace=(1.-smoothstep(.70,1.17,normal.y+.15))*clamp(1.6-dot(notch,notch),0.,1.);
      float joint=texture2D(fracture,uva*2.9+warp*.13).g;
      lithology=mix(lithology,vec3(.44,.43,.40)*(.30+1.23*cliff+.52*fissure+.22*joint),rockFace);
      materialWeight=max(materialWeight,rockFace*.91*(1.-smoothstep(1400.,3600.,d)));
    `);
    // Drawn after every other ground layer, so no aerial smear or tinted wash
    // shows through the wall. The haze still lies over it.
    const hazeLine='float dep=1.-exp(-d*(.000032-.000007*temperate));';
    if(!terrain.fragmentShader.includes(hazeLine))throw Error('The notch wall has no place in the terrain shader');
    terrain.fragmentShader=terrain.fragmentShader.replace(hazeLine,()=>hazeLine+`
      {
        // The wall of the notch: dark upright schist. It replaces every smeared
        // layer below it on steep ground.
        float notchTip=1.-normal.y;
        vec2 notchAt=(xz-vec2(165.,300.))/vec2(1050.,560.);
        // The skirt of the wall is steeper than it looks on the 6 m survey.
        float notchMask=(1.-smoothstep(.68,.98,dot(notchAt,notchAt)))*smoothstep(.035,.12,notchTip)
          *smoothstep(-1.,5.,wp.y-shoreLevel)*(1.-smoothstep(1500.,2600.,d));
        if(notchMask>.001){
          // u runs along the face, chosen from four strikes so leaves stay upright.
          float bearing=floor(atan(normal.z,normal.x+1e-5)*1.27324+.5)*.785398;
          float flatTop=1.-smoothstep(.075,.15,notchTip);
          vec2 wall=vec2(dot(wp.xz,vec2(-sin(bearing),cos(bearing))),wp.y*1.25);
          if(flatTop>.5)wall=mat2(.86,-.51,.51,.86)*wp.xz;
          // Grazing faces would blur every joint away; limit the footprint by range.
          float px=max(.03,min(length(fwidth(wp))*.75,d*.0022));
          // The survey slopes at 35 to 60 degrees, so height is foreshortened: keep leaves short.
          vec4 broad=notchSplit(wall,vec2(6.5,15.),px),fine=notchSplit(wall+vec2(3.1,7.7),vec2(1.9,4.4),px);
          vec3 print=texture2D(notchStone,wall*vec2(.055,.041)+.11*broad.w).rgb;
          // A second, far larger print keeps blocks and joints readable at 400 m.
          float grain=mix(lum(print),lum(texture2D(notchStone,wall*vec2(.0125,.0094)+.37).rgb),.42)/.43,speck=fieldGrain(wall*2.1+9.);
          speck=mix(.5,speck,1.-smoothstep(.2,.6,px));
          vec3 stone=vec3(.202,.218,.248)*(.28+.72*grain)*(.62+.52*broad.w+.30*fine.w)*(.84+.32*speck);
          // Close by, hairline cleavage and chips break each block face.
          float near=1.-smoothstep(35.,140.,d);
          if(near>0.){
            vec4 chip=texture2D(notchStone,wall*vec2(.31,.205)+.53+.04*broad.w);
            stone*=1.+near*(1.25*(lum(chip.rgb)-.43)+.5*(chip.a-.5));
          }
          // Rust bleeds from a few seams; lichen sits in small rosettes.
          float rust=smoothstep(.72,.82,fieldGrain(wall*vec2(1.3,.75)+11.))*smoothstep(.55,.70,fieldGrain(wall*.11+3.))*(1.-smoothstep(.5,1.2,px));
          stone=mix(stone,vec3(.250,.180,.138)*(.55+.45*grain),rust*.55);
          float lichen=smoothstep(.70,.80,fieldGrain(wall*1.25+23.))*smoothstep(.46,.62,fieldGrain(wall*.12+5.));
          stone=mix(stone,vec3(.50,.53,.44),lichen*.65*(1.-smoothstep(.35,.9,px)));
          float joint=max(broad.y,.8*fine.y),ledge=max(broad.z,.85*fine.z);
          // Chutes of broken rock run down between the ribs and fan out below.
          float chute=smoothstep(.70,.77,fieldGrain(vec2((wall.x+.2*wall.y)*.055,wall.y*.006)+17.))*(1.-flatTop);
          chute=max(chute,(1.-smoothstep(.16,.25,notchTip))*(1.-flatTop)*smoothstep(.68,.80,fieldGrain(xz*.045+31.)));
          float scree=fieldGrain(mat2(.80,-.60,.60,.80)*wall*1.9+41.)*.6+fieldGrain(mat2(.28,.96,-.96,.28)*wall*4.3)*.4;
          scree=mix(.5,scree,1.-smoothstep(.2,.6,px));
          float runnel=fieldGrain(vec2(wall.x*.42,wall.y*.045)+19.);
          stone=mix(stone,vec3(.262,.265,.275)*(.45+1.1*scree)*(.55+.9*runnel),chute*.72);
          joint*=1.-.6*chute;ledge*=1.-chute;
          stone*=1./(1.+2.6*max(0.,lum(stone)-.19)); // sun-facing blocks must not bleach
          // Turf and small spruce hold the ledges and the easier ground.
          float patchy=smoothstep(.36,.62,fieldGrain(wall*vec2(.17,.31)+13.));
          float soil=max(ledge*patchy,flatTop*smoothstep(.30,.52,fieldGrain(xz*.11+7.)+.3*(speck-.5)));
          // From close by, grass on a ledge is separate clumps, not a ruled
          // tan stripe along the top of each block.
          float upright=near*(1.-flatTop);
          float turf=soil*mix(1.,.78*smoothstep(.34,.66,fieldGrain(wall*2.3+41.)+.4*(speck-.5)),upright);
          vec3 sward=mix(vec3(.19,.225,.12),vec3(.315,.265,.14),smoothstep(.45,.70,fieldGrain(xz*.06+61.)))*(.60+.8*speck)
            *mix(1.,.45+1.1*fieldGrain(xz*.83+71.),1.-smoothstep(.3,1.,px))*(1.-.36*upright);
          stone=mix(stone,sward,turf);
          float clump=smoothstep(.63,.70,fieldGrain(vec2(wall.x*.92,wall.y*mix(.47,.92,flatTop))+53.))
            *smoothstep(.45,.6,fieldGrain(wall*vec2(.10,.19)+29.))*(1.-chute);
          clump*=max(soil,.35)*(1.-smoothstep(.7,1.8,px));
          stone=mix(stone,vec3(.105,.145,.095)*(.6+.8*speck),clump);
          vec3 along=normalize(vec3(-normal.z,.0001,normal.x));
          vec3 broken=normalize(normal+along*((.85*broad.x+.55*fine.x)*(1.-chute))+vec3(0.,.75*ledge,0.));
          vec3 skylight=mix(ambient,vec3(lum(ambient)),.80)*(.80+.34*broken.y);
          vec3 sunBeam=direct/max(.05,.14+1.02*incidence);sunBeam=mix(sunBeam,vec3(lum(sunBeam)),.84);
          vec3 beam=sunBeam*(.03+.34*max(0.,dot(broken,sun)));
          float hollow=(1.-.62*joint)*(1.-.22*(1.-fine.w)*(1.-chute));
          vec3 lit=pow(max(stone,vec3(0.)),vec3(2.2))*(skylight+beam)*hollow*1.25;
          // Dark schist stays cool grey under the pink dawn light.
          lit=mix(lit,lum(lit)*vec3(.85,.99,1.24),.92*(1.-turf)*(1.-clump));
          // Rock only where the ground is too steep to hold its soil; ribs of it
          // run down through the talus below.
          float crag=smoothstep(.22,.33,notchTip+.17*(fieldGrain(xz*.043+5.)-.5)+.13*(fieldGrain(wall*vec2(.19,.045)+2.)-.5));
          // East of the knob, level benches of scree and spruce cross the wall
          // and keep the long slopes from reading as streaks.
          float bench=smoothstep(.56,.70,fieldGrain(vec2(wall.x*.034,wp.y*.092+1.3*fieldGrain(wall*.047))+3.))
            *smoothstep(40.,150.,xz.x);
          crag*=1.-.9*bench;
          if(crag<.999){
            mat2 spin=mat2(.80,-.60,.60,.80);
            vec2 plan=spin*xz;
            // Bend the grid so fallen blocks do not sit in rows.
            plan+=1.7*(vec2(fieldGrain(plan*.31),fieldGrain(plan*.31+7.3))-.5);
            float fineSeen=1.-smoothstep(.2,.6,px);
            float block=fieldGrain(xz*.047+8.)>.58?3.3:1.7;
            vec4 rubble=notchLump(plan/block),bush=notchLump(plan/3.6+31.);
            float blockSeen=1.-smoothstep(.3,.75,px/block),gap=smoothstep(.44,.70,rubble.z+.35*(fieldGrain(plan*1.3)-.5))*blockSeen;
            float grit=mix(.5,fieldGrain(plan*1.9+9.),fineSeen);
            vec3 talus=vec3(.215,.224,.238)*(1.+.50*blockSeen*(rubble.w-.5))*(.66+.68*grit)*(1.-.32*gap)*(1.+.22*chute);
            vec3 duff=mix(vec3(.128,.158,.100),vec3(.178,.164,.104),smoothstep(.40,.66,fieldGrain(xz*.06+61.)))*(.55+.9*grit);
            float held=smoothstep(.44,.60,fieldGrain(xz*.052+13.)+.3*(fieldGrain(xz*.31)-.5))*(1.-.7*chute);
            vec3 ground=mix(talus,duff,held);
            // Brush and small spruce gather in patches and thin out up the chutes.
            float cover=smoothstep(.33,.66,fieldGrain(xz*.031+23.)+.34*(fieldGrain(xz*.13+3.)-.5))*(1.-.55*chute);
            cover=max(cover,.9*bench);
            float here=step(fract(bush.w*13.7),.07+.88*cover),girth=.28+.30*fract(bush.w*7.3);
            float soft=max(.06,.60*px/3.6),leaf=mix(.5,fieldGrain(plan*2.7),fineSeen);
            float reach=bush.z+.46*(leaf-.5)*fineSeen;
            float crown=here*(1.-smoothstep(girth-soft,girth+soft,reach));
            vec2 sunPlan=spin*normalize(sun.xz+vec2(1e-4));
            float shade=here*(1.-smoothstep(girth*.8,girth*1.2,length(bush.xy+sunPlan*girth*.9)))*(1.-crown);
            float kind=fract(bush.w*29.1);
            vec3 frond=kind<.56?vec3(.092,.140,.104):kind<.69?vec3(.305,.262,.110):kind<.78?vec3(.292,.172,.084)
              :kind<.86?vec3(.228,.100,.074):vec3(.170,.196,.108);
            // Dim at the skirt, broken into leaf clusters.
            frond*=(.42+1.16*leaf)*(1.12-.45*min(1.,reach/girth));
            vec2 lean=(rubble.xy*spin)*1.5*blockSeen,dome=(bush.xy*spin)/girth*.95;
            vec3 groundUp=normalize(normal+vec3(lean.x,0.,lean.y)),crownUp=normalize(vec3(dome.x,.55,dome.y));
            vec3 groundLit=pow(max(ground,vec3(0.)),vec3(2.2))*(mix(ambient,vec3(lum(ambient)),.80)*(.80+.34*groundUp.y)
              +sunBeam*(.03+.40*max(0.,dot(groundUp,sun))))*1.25*(1.-.55*shade);
            groundLit=mix(groundLit,lum(groundLit)*vec3(.85,.99,1.24),.9*(1.-held));
            vec3 crownLit=pow(max(frond,vec3(0.)),vec3(2.2))*(mix(ambient,vec3(lum(ambient)),.65)*(.78+.34*crownUp.y)
              +sunBeam*(.05+.46*max(0.,dot(crownUp,sun))))*1.25;
            lit=mix(mix(groundLit,crownLit,crown),lit,crag);
          }
          c=mix(c,lit,notchMask);
        }
        // Past the notch the valley is forest under haze, not streaks of colour.
        float farWood=smoothstep(620.,1150.,xz.x)*smoothstep(700.,1500.,d)*(1.-notchMask);
        if(farWood>.001){
          float crowns=fieldGrain(xz*.085)*.5+fieldGrain(xz*.021+4.)*.3+fieldGrain(xz*.0062+9.)*.2;
          c=mix(c,lum(c)*vec3(.91,1.0,.95)*(.50+crowns),.84*farWood);
        }
      }
    `).replace('void main(){',()=>`float notchHash(vec2 p){vec3 q=fract(vec3(p.xyx)*.1031);q+=dot(q,q.yzx+33.33);return fract((q.x+q.y)*q.z);}
// Nearest of a jittered grid: xy offset from its centre, z distance, w its own number.
vec4 notchLump(vec2 p){
  vec2 base=floor(p-.5),off=vec2(0.);float best=9.,id=0.;
  for(int j=0;j<2;j++)for(int i=0;i<2;i++){
    vec2 cell=base+vec2(float(i),float(j));
    vec2 gap=p-cell-.5-.7*(vec2(notchHash(cell),notchHash(cell+17.3))-.5);
    float q=dot(gap,gap);
    if(q<best){best=q;off=gap;id=notchHash(cell+5.1);}
  }
  return vec4(off,sqrt(best),id);
}
// Upright leaves of schist, broken into blocks. u runs along the wall, v up it.
// x: which way the face of the leaf turns, y: open joint, z: ledge on top, w: tone.
vec4 notchSplit(vec2 uv,vec2 size,float px){
  uv.x+=.07*uv.y+size.x*1.4*(fieldGrain(uv*vec2(.31,.17)/size.x)-.5);
  float run=uv.x/size.x,col=floor(run),f=fract(run);
  // Uneven widths: each boundary wanders.
  float left=.62*(notchHash(vec2(col,1.))-.5),right=1.+.62*(notchHash(vec2(col+1.,1.))-.5);
  if(f<left){col-=1.;f+=1.;right=left+1.;left=.62*(notchHash(vec2(col,1.))-.5);}
  else if(f>right){col+=1.;f-=1.;left=right-1.;right=1.+.62*(notchHash(vec2(col+1.,1.))-.5);}
  float rise=(uv.y+9.*size.y*notchHash(vec2(col,3.))+(f-.5)*size.x*3.*(notchHash(vec2(col,7.))-.5))/size.y;
  float row=floor(rise),g=fract(rise),r=notchHash(vec2(col,row+19.));
  float side=min(f-left,right-f)*size.x,top=(1.-g)*size.y,low=g*size.y;
  float joint=max(1.-smoothstep(.03*size.x,.03*size.x+1.3*px,side),.8*(1.-smoothstep(.08,.08+1.3*px,min(top,low))));
  float ledge=(1.-smoothstep(.05*size.y,.05*size.y+1.6*px,top))*step(.3,r);
  float turn=(f-left)/max(.05,right-left)>.30+.45*r?1.:-1.;
  float seen=1.-smoothstep(.22,.55,px/size.x);
  return vec4(turn*(.45+.55*r)*seen,joint*(.35+.65*seen),ledge*seen,mix(.5,r,.35+.65*seen));
}
void main(){`);
  }
  if(region==='moosehead'){
    // Rock-face field photograph, rectified and locally de-lit. Its remaining
    // joint pattern belongs on steep rhyolite walls within the Kineo headland.
    const localRock=texture('kineo-fracture-scan.webp');
    localRock.wrapS=localRock.wrapT=THREE.MirroredRepeatWrapping;
    terrain.uniforms.localRhyolite={value:localRock};
    terrain.uniforms.kineoSlopes={value:texture('moosehead-kineo-slopes.webp')};
    const kineoRock=`
      // Mount Kineo's rhyolite, fixed in world metres: upright joint prisms, short
      // breaks and long shelves. Colour comes in wall-sized zones, not per pixel.
      float aerieKnHash(vec3 i){
        vec3 q=fract(i*vec3(.1031,.1030,.0973));q+=dot(q,q.yxz+33.33);
        return fract((q.x+q.y)*q.z);
      }
      float aerieKnNoise(vec3 p){
        vec3 i=floor(p),f=p-i;f=f*f*(3.-2.*f);
        vec4 a=vec4(aerieKnHash(i),aerieKnHash(i+vec3(1,0,0)),aerieKnHash(i+vec3(0,1,0)),aerieKnHash(i+vec3(1,1,0)));
        vec4 b=vec4(aerieKnHash(i+vec3(0,0,1)),aerieKnHash(i+vec3(1,0,1)),aerieKnHash(i+vec3(0,1,1)),aerieKnHash(i+vec3(1,1,1)));
        vec4 k=mix(a,b,f.z);
        return mix(mix(k.x,k.y,f.x),mix(k.z,k.w,f.x),f.y);
      }
      // The two nearest cells of a jittered grid: this one, the one across its
      // nearest face, the distance to that face and the way to it.
      void aerieKnPrism(vec2 q,out vec2 id,out vec2 other,out float edge,out vec2 toward){
        vec2 i=floor(q),f=q-i,a=vec2(0.),b=vec2(1.),ia=i,ib=i;
        float d1=9.,d2=9.;
        for(int y=-1;y<=1;y++)for(int x=-1;x<=1;x++){
          vec2 o=vec2(float(x),float(y)),cell=i+o;
          vec2 r=o+.15+.7*vec2(aerieKnHash(vec3(cell,1.)),aerieKnHash(vec3(cell,2.)))-f;
          float d=dot(r,r);
          if(d<d1){d2=d1;b=a;ib=ia;d1=d;a=r;ia=cell;}
          else if(d<d2){d2=d;b=r;ib=cell;}
        }
        vec2 across=b-a;
        id=ia;other=ib;toward=across/max(length(across),.001);edge=max(0.,dot(.5*(a+b),toward));
      }
      // An open joint, kept at constant energy once it is narrower than a pixel.
      float aerieKnJoint(float away,float width,float px){
        float w=max(width,px);
        return (1.-smoothstep(.25*w,w,away))*min(1.,1.7*width/w);
      }
      // Pale crustose rosettes, yellow map lichen and black rock tripe, in patches.
      vec3 aerieKnLichen(vec3 stone,vec3 p,float shade,float px){
        float seen=1.-smoothstep(.9,2.8,px);
        float home=aerieKnNoise(p/13.+61.),spot=aerieKnNoise(p/1.7+vec3(0.,0.,23.))*.68+aerieKnNoise(p/.55+9.)*.32*seen;
        float pale=smoothstep(.60,.66,spot+(home-.5)*.55)*(.45+.55*seen);
        float gold=smoothstep(.66,.70,aerieKnNoise(p/2.9+47.)*.7+aerieKnNoise(p/.7)*.3+(aerieKnNoise(p/19.+5.)-.5)*.5);
        float tripe=smoothstep(.57,.66,aerieKnNoise(p/4.1+77.)*.62+spot*.38+(shade-.5)*.4);
        stone=mix(stone,vec3(.320,.338,.282),pale*.60);
        stone=mix(stone,vec3(.34,.275,.095),gold*.42*seen);
        return mix(stone,vec3(.052,.050,.040),tripe*.62);
      }
      vec3 aerieKineoRock(vec3 p,vec3 n,vec3 sun,float sunSeen,vec4 grain,vec4 mass,float px){
        float broad=aerieKnNoise(p/61.),mid=aerieKnNoise(p/17.+5.3),fine=aerieKnNoise(p/4.3+9.1);
        float nearSeen=1.-smoothstep(3.,7.,px),closeSeen=1.-smoothstep(.45,1.4,px);
        float height=p.y-312.23;
        vec2 lean=vec2(.05,-.07)*(p.y-400.);
        vec2 bend=vec2(aerieKnNoise(p/vec3(34.,110.,34.)+2.),aerieKnNoise(p/vec3(34.,110.,34.)+8.))-.5;
        vec2 sunward=normalize(sun.xz);
        // Buttresses some thirty metres wide, then columns within them.
        vec2 idB,otB,toB,idC,otC,toC;float eB,eC;
        aerieKnPrism((p.xz+lean*.6+bend*12.)/31.,idB,otB,eB,toB);eB*=31.;
        // Broken arrises: the joint wanders with small lumps and the scanned cracks.
        float chip=aerieKnNoise(p/vec3(2.3,3.1,2.3)+41.)-.5;
        aerieKnPrism((p.xz+lean+bend*5.+(mid-.5)*3.6+(fine-.5)*2.6+chip*1.3+(mass.gb-.5)*3.2)/9.5,idC,otC,eC,toC);eC*=9.5;
        float depthB=(aerieKnHash(vec3(idB,3.))-.5)*11.,stepB=(aerieKnHash(vec3(otB,3.))-.5)*11.-depthB;
        float depthC=(aerieKnHash(vec3(idC,4.))-.5)*3.6,stepC=(aerieKnHash(vec3(otC,4.))-.5)*3.6-depthC;
        // Each column breaks at its own heights, so short ledges step and stop.
        float tall=6.+13.*aerieKnHash(vec3(idC,5.));
        float bed=(p.y+dot(p.xz,vec2(.19,.13))+(mid-.5)*8.+(fine-.5)*3.8+chip*2.+(mass.g-.5)*3.)/tall+17.*aerieKnHash(vec3(idC,6.));
        float k=floor(bed),up=(k+1.-bed)*tall,down=(bed-k)*tall;
        float here=(aerieKnHash(vec3(idC,k))-.5)*4.4,above=(aerieKnHash(vec3(idC,k+1.))-.5)*4.4;
        float over=max(0.,above-here),tread=max(0.,here-above);
        // The sun stands above, so a lip throws its shadow down the wall.
        float underLip=(1.-smoothstep(.6,1.4+over*3.8+px,up))*smoothstep(.3,1.3,over)*nearSeen;
        float ledge=(1.-smoothstep(.0,max(1.1*px,min(tread,2.4)*.7),up))*smoothstep(.45,1.4,tread)*nearSeen;
        // Long shelves cross several buttresses and stop.
        float run=(p.y+dot(p.xz,vec2(.20,.17))+(broad-.5)*30.+(mid-.5)*9.)/43.;
        float shelf=floor(run+.5),past=(run-shelf)*43.;
        float held=smoothstep(.39,.55,aerieKnNoise(vec3(p.x/47.,shelf*5.17,p.z/47.)));
        float lip=held*smoothstep(-.8-.5*px,.0,past)*(1.-smoothstep(1.2,2.4+px,past));
        float drop=4.+11.*aerieKnNoise(vec3(p.x/13.,shelf*3.1,p.z/13.));
        float shade2=held*(1.-smoothstep(drop*.45,drop,-past))*(1.-smoothstep(-.6-.5*px,.2,past));
        // Deep chimneys run most of the way down.
        float chimney=smoothstep(.64,.76,aerieKnNoise(vec3(p.x+lean.x,p.y*.12,p.z+lean.y)/vec3(19.,26.,19.)+7.));
        // A proud neighbour on the sunward side shades this column or buttress.
        float castC=max(0.,stepC)*(.35+.65*smoothstep(-.35,.45,dot(toC,sunward)));
        float castB=max(0.,stepB)*(.35+.65*smoothstep(-.35,.45,dot(toB,sunward)));
        float shadeC=smoothstep(.1,1.2,castC)*(1.-smoothstep(.2,.6+castC*1.6+px,eC))*nearSeen;
        float shadeB=smoothstep(.4,3.,castB)*(1.-smoothstep(.5,1.5+castB*1.5,eB));
        vec3 t=normalize(vec3(-n.z,0.,n.x)+vec3(.00001,0.,0.));
        // Every column sits at its own angle to the sky and sun.
        float turn=(aerieKnHash(vec3(idC,31.))-.5)*nearSeen+(aerieKnHash(vec3(idC,k+31.))-.5)*.30*nearSeen;
        float nod=(aerieKnHash(vec3(idC,k+57.))-.5)*nearSeen;
        vec3 face=n+t*(turn*1.0+(aerieKnHash(vec3(idB,8.))-.5)*.55+(broad-.5)*.5)+vec3(0.,nod*.40+(mid-.5)*.28,0.);
        float flankC=smoothstep(0.,1.0,-stepC)*(1.-smoothstep(0.,.6-stepC*.8+px*.5,eC))*nearSeen;
        float flankB=smoothstep(0.,2.4,-stepB)*(1.-smoothstep(0.,1.2-stepB*.9,eB));
        face=mix(face,vec3(toC.x,.05,toC.y),flankC*.45);
        face=mix(face,vec3(toB.x,.05,toB.y),flankB*.7);
        face+=(t*(grain.g-.5)+vec3(0.,grain.b-.5,0.))*1.7*(1.-smoothstep(.5,2.6,px));
        // The same photograph enlarged fourfold gives relief that still reads
        // from across the bay, so a column face is never one flat plate.
        float massSeen=1.-smoothstep(3.5,11.,px);
        face+=(t*(mass.g-.5)*1.5+vec3(0.,(mass.b-.5)*1.6,0.))*massSeen;
        // Rounded, worn lumps between the joints.
        vec2 lump=vec2(aerieKnNoise(p/vec3(3.6,5.1,3.6)+13.),aerieKnNoise(p/vec3(5.,2.9,5.)+29.))-.5;
        face+=(t*lump.x*.9+vec3(0.,lump.y*1.1,0.))*(1.-smoothstep(1.4,4.,px));
        face=normalize(face);
        face=normalize(mix(face,vec3(n.x*.35,1.,n.z*.35),max(ledge,lip)*.40));
        // Colour zones follow the joints: grey weathered skin, buff felsite, rust.
        vec3 drift=p+vec3(bend.x*30.,(mid-.5)*22.,bend.y*30.)+vec3(fine-.5)*5.;
        float zoneA=aerieKnNoise(drift/vec3(74.,96.,74.)+3.);
        float zoneB=aerieKnNoise(drift/vec3(52.,70.,52.)+21.);
        vec3 stone=vec3(.265,.232,.176);
        stone=mix(stone,vec3(.225,.212,.180),smoothstep(.54,.64,zoneA));
        stone=mix(stone,vec3(.375,.332,.248),1.-smoothstep(.43,.55,zoneA));
        stone=mix(stone,vec3(.33,.212,.098),smoothstep(.60,.72,zoneB)*.85);
        stone*=1.+(aerieKnHash(vec3(idC,k+83.))-.5)*.22*nearSeen+(aerieKnHash(vec3(idB,83.))-.5)*.20+(mid-.5)*.12;
        stone*=mix(1.,clamp(.36+1.24*mass.r,.55,1.45),massSeen);
        // Where a slab has fallen the face is fresh and pale, under a shadowed brow.
        float slab=(p.y+(bend.x+bend.y)*24.+(mid-.5)*5.)/37.+7.*aerieKnHash(vec3(idB,11.));
        float scar=step(.81,aerieKnHash(vec3(idB,floor(slab)+19.)))*smoothstep(.2,.8+px,eB);
        stone=mix(stone,vec3(.46,.40,.30)*(.90+.20*fine),scar*.88);
        float brow=scar*(1.-smoothstep(1.5,4.5+px,(1.-fract(slab))*37.));
        // Black lichen and seepage hang from the rim and the shelves in long streaks.
        vec3 hang=vec3(p.x+lean.x*.25+(mid-.5)*1.6,p.y,p.z+lean.y*.25+(mid-.5)*1.6);
        float thread=aerieKnNoise(hang/vec3(4.6,95.,4.6))*.66+aerieKnNoise(hang/vec3(1.9,44.,1.9)+4.)*.34*(1.-smoothstep(.8,2.5,px));
        float curtain=aerieKnNoise(vec3(p.x/38.,p.y/83.,p.z/38.)+17.);
        float seep=(1.-smoothstep(.47,.62,thread+(.55-curtain)*1.15-.09*smoothstep(400.,480.,p.y)))*(1.-.75*scar);
        seep=max(seep,held*(1.-smoothstep(4.,26.,-past))*step(past,0.)*smoothstep(.46,.62,thread)*.8*(1.-scar));
        stone=mix(stone,vec3(.070,.070,.064),seep*.70*(1.-.55*smoothstep(3.,9.,px)));
        float speck=1.-smoothstep(.35,1.9,px);
        stone*=1.+(grain.r-.52)*.95*speck;
        stone*=mix(1.,.55+.48*grain.a,speck);
        stone=aerieKnLichen(stone,p,seep,px);
        // Edge wear: a paler broken arris on the sunward side of each joint.
        float arris=(1.-smoothstep(.10,.35+px*.3,eC))*smoothstep(-.1,.5,dot(toC,sunward))*smoothstep(.42,.62,aerieKnNoise(p/6.3+3.));
        arris=max(arris,(1.-smoothstep(.10,.30+px*.3,down))*smoothstep(.45,.65,aerieKnNoise(p/5.1+71.)));
        stone=mix(stone,stone*1.45+vec3(.025),arris*.42*(1.-smoothstep(1.,2.8,px)));
        // Small spruce and birch hold the treads.
        float tuft=aerieKnNoise(p/vec3(2.4,4.6,2.4)),sprig=aerieKnNoise(p/1.05+2.);
        float colony=aerieKnNoise(p/vec3(26.,15.,26.)+11.);
        float root=ledge*.20+lip*.34+chimney*.14+(colony-.62)*1.25;
        float leafy=smoothstep(.40,.50,root+(tuft-.5)*.9+(sprig-.5)*.5*closeSeen);
        vec3 bough=mix(vec3(.022,.038,.022),vec3(.075,.095,.034),sprig)*(.55+.9*tuft);
        float rubble=1.-smoothstep(1.2,5.,height+(fine-.5)*3.+(mid-.5)*2.5);
        stone=mix(stone,vec3(.20,.20,.19)*(.55+.9*aerieKnNoise(p/1.6)),rubble*.8);
        stone*=mix(vec3(1.),vec3(.34,.37,.40),1.-smoothstep(.15,.75,height+(fine-.5)*.5));
        float crack=aerieKnJoint(eC,.42,px)*smoothstep(.25,.8,aerieKnHash(vec3(idC+otC,9.))+(fine-.5)*1.2)*nearSeen;
        crack=max(crack,aerieKnJoint(min(up,down),.50,px)*step(.30,aerieKnHash(vec3(idC,k+7.)))*nearSeen*.9);
        crack=max(crack,aerieKnJoint(eB,1.0,px)*smoothstep(.3,.7,mid+(broad-.5)));
        vec3 albedo=mix(stone,bough,leafy);
        face=normalize(mix(face,normalize(n*.5+vec3(0.,.7,0.)+vec3(tuft-.5,sprig-.5,0.)),leafy));
        float open=(1.-.72*underLip)*(1.-.62*shadeC)*(1.-.62*shadeB)*(1.-.60*crack*(1.-leafy));
        open*=(1.-.70*shade2)*(1.-.48*chimney)*(1.-.55*brow);
        // Cool sky fill and a low warm sun from the north, across the water.
        vec3 skyLight=vec3(1.02,.93,.85)*max(.12,.66+.50*face.y);
        vec3 sunLight=vec3(4.7,3.3,1.85)*max(0.,dot(face,sun)*.82+.18)*sunSeen;
        // Held to the warm, pale wall the far shore is known by.
        vec3 lit=albedo*(skyLight*mix(open,1.,.12)+sunLight*mix(1.,open,.82))*vec3(2.15,1.88,1.50);
        // Narrow sunlit treads must not sparkle as dashes across the face.
        return lit/(1.+.9*max(0.,max(lit.r,max(lit.g,lit.b))-.55));
      }
      // The floor under the fallen blocks (they are separate geometry): broken
      // chips, soil and needle litter, darker in the gaps.
      vec3 aerieKineoScree(vec3 p,vec3 n,vec3 sun,float blocks,float px){
        float mid=aerieKnNoise(p/11.+31.),fine=aerieKnNoise(p/2.6+7.),tiny=aerieKnNoise(p/.8+3.);
        float seen=1.-smoothstep(.5,2.2,px),seenBig=1.-smoothstep(2.5,8.,px);
        vec3 floorTone=mix(vec3(.052,.043,.022),vec3(.040,.066,.022),smoothstep(.40,.62,mid));
        floorTone=mix(floorTone,vec3(.135,.086,.038),smoothstep(.58,.74,aerieKnNoise(p/6.+13.))*.7);
        floorTone*=1.+(fine-.5)*.9*seenBig+(tiny-.5)*.9*seen;
        // Chips of the same stone, lost in soil and lichen.
        float chips=smoothstep(.44,.68,aerieKnNoise(p/1.35+17.)*.6+fine*.4);
        vec3 stoneTone=mix(vec3(.085,.078,.060),vec3(.20,.175,.125),chips*seen+.40*(1.-seen));
        stoneTone=mix(stoneTone,vec3(.098,.112,.082),smoothstep(.56,.72,mid+(tiny-.5)*.3*seen)*.75);
        float cover=blocks*smoothstep(.30,.62,aerieKnNoise(p/4.+51.)*.55+mid*.45+.18*blocks);
        vec3 albedo=mix(floorTone,stoneTone,cover)*(1.+(fine-.5)*.5*seenBig);
        vec3 face=normalize(vec3(n.x,1.,n.z)+vec3(tiny-.5,0.,fine-.5)*1.2*seen);
        // A shaded floor among the blocks: the lake return added later
        // turns anything brighter into what reads as lying snow.
        vec3 skyLight=vec3(.74,.73,.72)*max(.15,.55+.50*face.y);
        vec3 sunLight=vec3(3.0,2.15,1.25)*max(0.,dot(face,sun)*.8+.2);
        return albedo*(skyLight+sunLight)*.46;
      }
    `;
    terrain.uniforms.kineoPanel={value:0};
    terrain.fragmentShader='uniform sampler2D localRhyolite,kineoSlopes;uniform float kineoPanel;\n'+kineoRock+terrain.fragmentShader
      .replace('vec3 normal=normalize(norm);', `
        vec3 normal=normalize(norm);
        // USGS 1 m bare earth survey, east/up/south axes. Keep the shoreline apron independent.
        vec2 lidarUv=(wp.xz-vec2(-422.,-1750.))/vec2(1150.,1140.);
        float lidarEdge=min(min(lidarUv.x,lidarUv.y),min(1.-lidarUv.x,1.-lidarUv.y));
        vec3 lidar=texture2D(kineoSlopes,vec2(lidarUv.x,1.-lidarUv.y)).rgb;
        vec2 tilt=lidar.rg*2.-1.;
        vec3 measuredNormal=vec3(tilt.x,sqrt(max(.0001,1.-dot(tilt,tilt))),tilt.y);
        float localSurvey=smoothstep(.004,.034,lidarEdge)*smoothstep(315.,329.,wp.y);
        normal=normalize(mix(normal,measuredNormal,.85*localSurvey));`)
      .replace('float dep=1.-exp(-d*(.000032-.000007*temperate));',`
        // The overhead photograph cannot see a wall, so the headland's steep
        // ground is shaded from its own structure in world metres.
        float headland=smoothstep(-1090.,-990.,wp.x)*(1.-smoothstep(690.,750.,wp.x))
          *smoothstep(-2300.,-2200.,wp.z)*(1.-smoothstep(-100.,-40.,wp.z))*step(312.3,wp.y);
        vec3 rockGeom=normalize(norm);
        // The east cliff model and its survey apron meet inside this strip.
        // Both sides of the rim take the same broad surface frame.
        float cliffStation=min(wp.z+1241.5,-1060.5-wp.z);
        float cliffSide=1.-smoothstep(38.,52.,abs(wp.x-289.));
        float cliffBorder=min(cliffStation,min(wp.y-314.,500.-wp.y));
        float cliffRim=(1.-smoothstep(1.,24.,abs(cliffBorder)))*cliffSide;
        vec3 broadFace=normalize(vec3(1.,.18+.043*sin(wp.y*.052+wp.z*.016),
          -.34+.15*sin(wp.z*.037+wp.y*.014)+.11*sin(wp.y*.055)));
        rockGeom=normalize(mix(rockGeom,broadFace,cliffRim*.6));
        float kineoSteep=headland*max(smoothstep(.18,.40,max(1.-rockGeom.y,1.-normal.y)),
          cliffSide*smoothstep(0.,9.,cliffBorder));
        // Below the wall: talus and woodland floor. Flat open lawn keeps its photograph.
        float footHigh=wp.y-312.23;
        float kineoFoot=headland*(1.-kineoSteep)*smoothstep(.5,2.5,footHigh)*(1.-smoothstep(75.,120.,footHigh))
          *max(1.-smoothstep(.93,.975,rockGeom.y),smoothstep(.25,.55,surveyedCover));
        vec3 wallDx=dFdx(wp),wallDy=dFdy(wp);
        float kineoPx=length(abs(wallDx)+abs(wallDy));
        if(kineoSteep>.002){
          // Rectified rhyolite photograph: tone, joint slopes and hollows.
          vec2 along=vec2(wp.x*.55-wp.z*.84,wp.y+.11*(wp.x+wp.z));
          vec2 grainUv=along/vec2(34.,6.8);
          vec3 grainX=vec3(.55,0.,-.84),grainY=vec3(.11,1.,.11);
          vec4 grain=textureGrad(localRhyolite,grainUv,vec2(dot(wallDx,grainX),dot(wallDx,grainY))/vec2(34.,6.8),
            vec2(dot(wallDy,grainX),dot(wallDy,grainY))/vec2(34.,6.8));
          // Warped a little so the enlarged copy does not repeat in rows.
          vec2 massSize=vec2(139.,27.8);
          vec2 massUv=along/massSize+vec2(.37,.21)+.22*vec2(aerieKnNoise(wp/53.+11.),aerieKnNoise(wp/47.+37.));
          vec4 mass=textureGrad(localRhyolite,massUv,vec2(dot(wallDx,grainX),dot(wallDx,grainY))/massSize,
            vec2(dot(wallDy,grainX),dot(wallDy,grainY))/massSize);
          vec3 wall=aerieKineoRock(wp,rockGeom,sun,mix(1.,occ.r,.3),grain,mass,kineoPx);
          // The east wall model stands squarer to the sun than the measured
          // ground around it; bring the two faces to one tone.
          wall*=1.-kineoPanel*(.30+.20*(aerieKnNoise(wp/vec3(17.,41.,17.)+5.)-.5));
          c=mix(c,wall,kineoSteep);
        }
        if(kineoFoot>.002){
          float tongue=aerieKnNoise(wp/23.+57.);
          float blocks=clamp((1.-smoothstep(.84,.99,rockGeom.y))*1.05+(tongue-.55)*1.7
            +.35*smoothstep(10.,40.,footHigh),0.,1.)*(1.-smoothstep(65.,110.,footHigh+(tongue-.5)*40.));
          c=mix(c,aerieKineoScree(wp,rockGeom,sun,blocks,kineoPx)*mix(.72,1.,occ.r),kineoFoot*.94);
        }
        // Later cliff passes must not stripe this ground a second time.
        normal=normalize(mix(normal,vec3(0.,1.,0.),max(kineoSteep,kineoFoot)));
        float dep=1.-exp(-d*mix(.000025,.000016,smoothstep(4200.,7000.,d)));`);
  }
  if(survey.innerCenter && settings.detailOrtho!==false){
    terrain.uniforms.detailOrtho={value:texture('atlas-'+region+'-detail.webp')};
    terrain.uniforms.orthoOrigin={value:new THREE.Vector2(focusX,focusZ)};
    terrain.fragmentShader='uniform sampler2D detailOrtho;uniform vec2 orthoOrigin;\n'+terrain.fragmentShader.replace('photo=mix(photo,vec3(lum(photo))', `
        vec2 focus=xz-orthoOrigin;
        float blend=1.-smoothstep(1330.,1440.,max(abs(focus.x),abs(focus.y)));
        photo=mix(photo,texture2D(detailOrtho,vec2(focus.x,-focus.y)/2900.+.5).rgb,blend);
        photo=mix(photo,vec3(lum(photo))`);
  }
  if(survey.cityCenter){
    terrain.uniforms.cityOrtho={value:texture('atlas-surry-city-detail.webp')};
    terrain.uniforms.streetOrtho={value:texture('keene-downtown-ortho.webp')};
    terrain.uniforms.cityOrigin={value:new THREE.Vector2(cityX,cityZ)};
    terrain.fragmentShader='uniform sampler2D cityOrtho,streetOrtho;uniform vec2 cityOrigin;\n'+terrain.fragmentShader.replace('photo=mix(photo,vec3(lum(photo))', `
        vec2 downtown=xz-cityOrigin;
        float cityBlend=1.-smoothstep(1330.,1440.,max(abs(downtown.x),abs(downtown.y)));
        photo=mix(photo,texture2D(cityOrtho,vec2(downtown.x,-downtown.y)/2900.+.5).rgb,cityBlend);
        vec2 streetUv=vec2((xz.x-1640.)/640.,1.-(xz.y-4210.)/720.);
        vec2 edgeMeters=min(streetUv,1.-streetUv)*vec2(640.,720.);
        float streetBlend=smoothstep(0.,20.,min(edgeMeters.x,edgeMeters.y));
        photo=mix(photo,texture2D(streetOrtho,streetUv).rgb,streetBlend);
        photo=mix(photo,vec3(lum(photo))`).replace('/* canopy transmission */', `
        // Retain the photographed parking lanes, paving and building shadows.
        vec3 urbanSurface=pow(max(photo,vec3(0.)),vec3(2.2))*vec3(.95,.97,1.);
        c=mix(c,urbanSurface,cityBlend*mix(.59,.94,streetBlend)*(1.-.60*veg));
        /* canopy transmission */`);
  }
  waterfront?.applyTerrain(terrain);
  // The survey texture covers kilometres. Within gliding distance of the shore,
  // rasterize metres from the actual clipped lake polygon or sea/terrain cut.
  // The same small field follows the bird and serves the water and exposed bank.
  function localShoreField(){
    const count=144,spacing=1.5,reach=32,span=count*spacing,cell=192;
    const bins=new Map(),pixels=new Uint8Array(count*count*4),squared=new Float32Array(count*count);
    const nearestX=new Float32Array(squared.length),nearestZ=new Float32Array(squared.length);
    pixels.fill(255);
    const map=new THREE.DataTexture(pixels,count,count,THREE.RGBAFormat);
    map.minFilter=map.magFilter=THREE.LinearFilter;map.needsUpdate=true;
    const origin=new THREE.Vector2(1e7,1e7);
    const uniforms={localBank:{value:map},bankOrigin:{value:origin},bankSpan:{value:span}};
    const key=(x,z)=>x+z*8192,caldera=region==='crater'?new Map():null;
    function add(ax,az,bx,bz){
      const dx=bx-ax,dz=bz-az,den=dx*dx+dz*dz;
      if(den<.0001)return;
      const segment=[ax,az,bx,bz,dx,dz,1/den];
      if(caldera){
        for(let j=Math.floor((Math.min(az,bz)-48)/cell);j<=Math.floor((Math.max(az,bz)+48)/cell);j++)
          for(let i=Math.floor((Math.min(ax,bx)-48)/cell);i<=Math.floor((Math.max(ax,bx)+48)/cell);i++){
            const k=key(i,j);if(!caldera.has(k))caldera.set(k,[]);caldera.get(k).push(segment);
          }
      }
      for(let j=Math.floor(Math.min(az,bz)/cell);j<=Math.floor(Math.max(az,bz)/cell);j++)
        for(let i=Math.floor(Math.min(ax,bx)/cell);i<=Math.floor(Math.max(ax,bx)/cell);i++){
          const k=key(i,j);if(!bins.has(k))bins.set(k,[]);bins.get(k).push(segment);
        }
    }
    if(survey.shore?.length){
      for(const loop of [survey.shore,...(survey.shoreHoles||[])])
        for(let i=0,j=loop.length-1;i<loop.length;j=i++)add(...loop[j],...loop[i]);
    }
    function terrainEdges(grid,keepBed){
      if(survey.shore?.length)return;
      const xyz=grid.attributes.position.array,tri=grid.index.array,level=settings.water+.16;
      let kept=0;
      for(let i=0;i<tri.length;i+=3){
        const a=tri[i]*3,b=tri[i+1]*3,c=tri[i+2]*3;
        const wetA=xyz[a+1]<level,wetB=xyz[b+1]<level,wetC=xyz[c+1]<level;
        // The ocean terrain shader discards everything below level + 1 mm.
        // Keep the complete shoreline triangles and the separately shaded brook beds.
        if(!keepBed&&wetA&&wetB&&wetC)continue;
        if(kept<i){tri[kept]=tri[i];tri[kept+1]=tri[i+1];tri[kept+2]=tri[i+2];}
        kept+=3;
        if(wetA===wetB&&wetB===wetC)continue;
        // The lone vertex of its sign touches both intersected triangle edges.
        const lone=wetB===wetC?a:wetA===wetC?b:c,first=lone===a?b:a,last=lone===c?b:c;
        const t=(level-xyz[lone+1])/(xyz[first+1]-xyz[lone+1]);
        const u=(level-xyz[lone+1])/(xyz[last+1]-xyz[lone+1]);
        add(lerp(xyz[lone],xyz[first],t),lerp(xyz[lone+2],xyz[first+2],t),
            lerp(xyz[lone],xyz[last],u),lerp(xyz[lone+2],xyz[last+2],u));
      }
      if(kept<tri.length)grid.setIndex(new THREE.BufferAttribute(tri.subarray(0,kept),1));
    }
    let cellX=Infinity,cellZ=Infinity;
    function update(player){
      if(player.y>settings.water+350){
        cellX=Infinity;cellZ=Infinity;origin.set(1e7,1e7);return;
      }
      const x=Math.round(player.x/32),z=Math.round(player.z/32);
      if(x===cellX&&z===cellZ)return;
      cellX=x;cellZ=z;
      const ox=x*32-span*.5,oz=z*32-span*.5,nearby=new Set();
      for(let j=Math.floor((oz-reach)/cell);j<=Math.floor((oz+span+reach)/cell);j++)
        for(let i=Math.floor((ox-reach)/cell);i<=Math.floor((ox+span+reach)/cell);i++)
          for(const line of bins.get(key(i,j))||[])nearby.add(line);
      if(!nearby.size){origin.set(1e7,1e7);return;}
      squared.fill(reach*reach);
      for(const [ax,az,bx,bz,dx,dz,inv] of nearby){
        const x0=Math.max(0,Math.floor((Math.min(ax,bx)-reach-ox)/spacing));
        const x1=Math.min(count-1,Math.ceil((Math.max(ax,bx)+reach-ox)/spacing));
        const z0=Math.max(0,Math.floor((Math.min(az,bz)-reach-oz)/spacing));
        const z1=Math.min(count-1,Math.ceil((Math.max(az,bz)+reach-oz)/spacing));
        if(x0>x1||z0>z1)continue;
        for(let j=z0;j<=z1;j++){
          const rz=oz+(j+.5)*spacing-az;
          for(let i=x0;i<=x1;i++){
            const rx=ox+(i+.5)*spacing-ax,t=clamp((rx*dx+rz*dz)*inv,0,1);
            const ex=rx-dx*t,ez=rz-dz*t,k=j*count+i;
            const dist=ex*ex+ez*ez;
            if(dist<squared[k]){squared[k]=dist;nearestX[k]=ex;nearestZ[k]=ez;}
          }
        }
      }
      for(let i=0;i<squared.length;i++){
        const k=i*4;pixels[k]=Math.round(255/reach*Math.sqrt(squared[i]));
        pixels[k+1]=Math.round(128+127/reach*nearestX[i]);pixels[k+2]=Math.round(128+127/reach*nearestZ[i]);
      }
      origin.set(ox,oz);map.needsUpdate=true;
    }
    // The land DEM reports the lake surface over most of the basin. At rim
    // distances that false surface and the water share a depth-buffer value.
    // Recover the submerged triangles from the georeferenced USGS sonar grid.
    const soundings=region==='crater'?window.calderaBathymetry:null;
    const depths=soundings?bytes(soundings.depth):null;
    function sounding(x,z){
      const {width,height,step}=soundings;
      const u=(x-soundings.x)/step,v=(z-soundings.z)/step,i=Math.floor(u),j=Math.floor(v);
      if(i<0||j<0||i>=width-1||j>=height-1)return 0;
      const k=i+j*width,s=u-i,t=v-j,unit=600/(255*255);
      return unit*lerp(lerp(depths[k]**2,depths[k+1]**2,s),
        lerp(depths[k+width]**2,depths[k+width+1]**2,s),t);
    }
    function calderaBed(x,z,y){
      // The caldera survey measures the lake surface, with quarter-metre
      // quantization at the shoreline. Low triangular cells can emerge above
      // the actual lake inside its polygon. Grade only this narrow shallow belt.
      const level=settings.water+.16;
      if(y>level+2.8)return y;
      const depth=sounding(x,z);
      if(depth>0){
        const shoreBlend=1.-smoothstep(y-level,.15,2.8);
        const bed=level-depth*shoreBlend;
        if(bed<y)return bed;
      }
      if(y<level-.6)return y;
      const nearby=caldera.get(key(Math.floor(x/cell),Math.floor(z/cell)));
      if(!nearby)return y;
      let nearest=48*48;
      for(const [ax,az,,,dx,dz,inv] of nearby){
        const rx=x-ax,rz=z-az,t=clamp((rx*dx+rz*dz)*inv,0,1);
        nearest=Math.min(nearest,(rx-t*dx)**2+(rz-t*dz)**2);
      }
      if(nearest>=48*48||!inLoop(x,z,survey.shore))return y;
      const d=Math.sqrt(nearest),strength=(1.-smoothstep(d,33,48))*(1.-smoothstep(y-level,.80,2.8));
      const bed=level-.31-Math.min(1.3,d*.13);
      return lerp(y,Math.min(y,bed),strength);
    }
    function closestBank(x,z){
      const ix=Math.floor(x/cell),iz=Math.floor(z/cell);
      let best=32*32,yaw=0;
      for(let j=iz-1;j<=iz+1;j++)for(let i=ix-1;i<=ix+1;i++){
        for(const [ax,az,,,dx,dz,inv] of bins.get(key(i,j))||[]){
          const rx=x-ax,rz=z-az,t=clamp((rx*dx+rz*dz)*inv,0,1);
          const d=(rx-dx*t)**2+(rz-dz*t)**2;
          if(d<best){best=d;yaw=Math.atan2(-dz,dx);}
        }
      }
      return {distance:best<1024?Math.sqrt(best):Infinity,yaw,stream:false};
    }
    return {uniforms,terrainEdges,update,calderaBed,closestBank};
  }
  const shoreDetail=settings.water!==undefined?localShoreField():null;
  castleSurface=castleArea?.surfacePatch(5440,1835,190,(x,z)=>regionalElevation(x,z,false));
  if(region==='crater')ship=window.makePhantomShip(THREE,scene,texture,settings.water+.16);

  // Keep one ground mesh per 64 m square. Refine the survey near the eagle
  // without drawing the coarse grid underneath it or allocating the whole
  // 1.6-million-triangle ridge at startup.
  const tableMeshes=[];
  let tableMaterial=null;
  function tableGeometry(left,top,step){
    const segments=64/step;
    const g=new THREE.PlaneGeometry(64,64,segments,segments);g.rotateX(-Math.PI/2);
    const p=g.attributes.position,n=g.attributes.normal;
    for(let row=0;row<=segments;row++)for(let col=0;col<=segments;col++){
      const x=left+col*step,z=top+row*step,i=row*(segments+1)+col;
      let y=elevation(x,z);
      // Constrain border vertices to their common 4 m polyline, independently
      // of the currently selected resolution on the adjacent square.
      if((row===0||row===segments)&&x%4){
        const a=Math.floor(x/4)*4;y=lerp(elevation(a,z),elevation(a+4,z),(x-a)/4);
      }else if((col===0||col===segments)&&z%4){
        const a=Math.floor(z/4)*4;y=lerp(elevation(x,a),elevation(x,a+4),(z-a)/4);
      }
      p.setXYZ(i,x,y,z);
      const dx=elevation(x-.5,z)-elevation(x+.5,z),dz=elevation(x,z-.5)-elevation(x,z+.5);
      const len=Math.hypot(dx,1,dz);n.setXYZ(i,dx/len,1/len,dz/len);
    }
    g.computeBoundingSphere();
    return g;
  }
  function buildTable(){
    tableMaterial=terrain.clone();
    tableMaterial.uniforms={...terrain.uniforms,aerial:{value:texture('dixville-table-ortho.webp')}};
    tableMaterial.fragmentShader=terrain.fragmentShader.replace(/vec3 photo=mix\(texture2D\(aerial,photoUv\).*?;/,
      'vec3 photo=texture2D(aerial,vec2((xz.x+256.)/512.,(512.-xz.y)/384.)).rgb;')
      .replace('photo=mix(photo,texture2D(detailOrtho,vec2(focus.x,-focus.y)/2900.+.5).rgb,blend);','');
    window.finishDixvilleTableRock(tableMaterial);
    for(let z=128;z<512;z+=64)for(let x=-256;x<256;x+=64){
      const mesh=new THREE.Mesh(tableGeometry(x,z,4),tableMaterial);
      mesh.userData.terrainCaster=true;
      mesh.name='Table Rock · lidar ground';scene.add(mesh);
      tableMeshes.push({mesh,x,z,y:elevation(x+32,z+32),step:4});
    }
  }
  const compactTable=window.matchMedia('(pointer: coarse)').matches;
  function updateTable(eye){
    if(!tableMeshes.length)return;
    let next=null,priority=Infinity,target=4;
    for(const tile of tableMeshes){
      const d=Math.hypot(eye.x-tile.x-32,eye.z-tile.z-32,eye.y-tile.y);
      const step=d<(tile.step<=1?125:100)?(compactTable?1:.5):d<(tile.step<=2?350:300)?2:4;
      if(step===tile.step)continue;
      const rank=step<tile.step?d:2500-d*.01;
      if(rank<priority){next=tile;priority=rank;target=step;}
    }
    if(!next)return;
    const old=next.mesh.geometry;
    next.mesh.geometry=tableGeometry(next.x,next.z,target);next.step=target;old.dispose();
  }
  const distantTiles=[];
  let detailX=Infinity,detailZ=Infinity;
  function updateDistantTerrain(player){
    if(!distantTiles.length||Math.abs(player.x-detailX)+Math.abs(player.z-detailZ)<45)return;
    detailX=player.x;detailZ=player.z;
    for(const t of distantTiles){
      const dx=Math.max(t.left-player.x,0,player.x-t.right),dz=Math.max(t.top-player.z,0,player.z-t.bottom);
      const next=window.aerieTerrainIndices.select(t.grid,t.native,t.reduced,Math.hypot(dx,dz));
      if(t.grid.index!==next)t.grid.setIndex(next);
    }
  }
  const repairedLanding=region==='moosehead'?window.aerieRegionalLandforms.get('rockwood'):null;
  const brookMeshes=[];
  let worldOtterMetadata=null;
  function patch(left,top,width,depth,nx,nz,localBed=false,trimmedLanding=false){
    // Cut the existing terrain around the high-resolution inset. The same
    // survey supplies the drawn rock, physical surface and waterfall rails.
    for(const survey of measuredTerrain){
      if(survey===repairedLanding)continue;
      const [xl,zt,xr,zb]=survey.rect,right=left+width,bottom=top+depth;
      const l=Math.max(left,xl),t=Math.max(top,zt),r=Math.min(right,xr),b=Math.min(bottom,zb);
      if(l<r&&t<b){
        for(const [ax,az,bx,bz] of [[left,top,right,t],[left,b,right,bottom],[left,t,l,b],[r,t,right,b]]){
          if(ax<bx&&az<bz)patch(ax,az,bx-ax,bz-az,Math.max(1,Math.ceil(nx*(bx-ax)/width)),Math.max(1,Math.ceil(nz*(bz-az)/depth)),localBed);
        }
        return;
      }
    }
    if(kineo){
      // Reserve the measured wall and wave margin. Their adjoining survey
      // meets the local GLB at its exact contour vertices in native metres.
      const right=left+width,bottom=top+depth;
      for(const {rect:[xl,zt,xr,zb]} of kineo.areas){
        const l=Math.max(left,xl),t=Math.max(top,zt),r=Math.min(right,xr),b=Math.min(bottom,zb);
        if(l>=r||t>=b)continue;
        for(const [ax,az,bx,bz] of [[left,top,right,t],[left,b,right,bottom],[left,t,l,b],[r,t,right,b]]){
          if(ax<bx&&az<bz)patch(ax,az,bx-ax,bz-az,Math.max(1,Math.ceil(nx*(bx-ax)/width)),Math.max(1,Math.ceil(nz*(bz-az)/depth)),localBed);
        }
        return;
      }
    }
    if(localDEM&&!localBed){
      const {x,z,half}=localDEM,right=left+width,bottom=top+depth;
      const l=Math.max(left,x-half),t=Math.max(top,z-half),r=Math.min(right,x+half),b=Math.min(bottom,z+half);
      if(l<r&&t<b){
        for(const [ax,az,bx,bz] of [[left,top,right,t],[left,b,right,bottom],[left,t,l,b],[r,t,right,b]]){
          if(ax<bx&&az<bz)patch(ax,az,bx-ax,bz-az,Math.ceil(nx*(bx-ax)/width),Math.ceil(nz*(bz-az)/depth));
        }
        return;
      }
    }
    // Lay the harbor cut over the existing lattice. Cutting at arbitrary shore
    // coordinates would retessellate a full regional tile and move its distant
    // bank heights. Only the one-cell collar uses a shortened interval.
    if(repairedLanding&&!trimmedLanding){
      const [x0,z0,x1,z1]=repairedLanding.rect,dx=width/nx,dz=depth/nz;
      const l=Math.max(left,x0),r=Math.min(left+width,x1),t=Math.max(top,z0),b=Math.min(top+depth,z1);
      if(l<r&&t<b){
        const cols=[0,Math.max(0,Math.floor((l-left)/dx)),Math.min(nx,Math.ceil((r-left)/dx)),nx];
        const rows=[0,Math.max(0,Math.floor((t-top)/dz)),Math.min(nz,Math.ceil((b-top)/dz)),nz];
        for(let j=0;j<3;j++)for(let i=0;i<3;i++){
          const n=cols[i+1]-cols[i],m=rows[j+1]-rows[j];
          if(n<=0||m<=0||i===1&&j===1)continue;
          patch(left+cols[i]*dx,top+rows[j]*dz,n*dx,m*dz,n,m,localBed,true);
        }
        const ax=left+cols[1]*dx,bx=left+cols[2]*dx,az=top+rows[1]*dz,bz=top+rows[2]*dz;
        for(const [x,z,u,v] of [[ax,az,bx,t],[ax,b,bx,bz],[ax,t,l,b],[r,t,bx,b]]){
          if(u-x>.0001&&v-z>.0001)patch(x,z,u-x,v-z,Math.ceil((u-x)/dx),Math.ceil((v-z)/dz),localBed,true);
        }
        return;
      }
    }
    // The 2 m Ocean Path survey resolves joints that the standard 4 m
    // mesh bridges over. Refine only coastal inner tiles; doubled segments
    // retain every existing sample along adjoining tile borders.
    const acadiaLedge=acadia && width<=365 && depth<=365 &&
      left<1300 && left+width>-280 && top<1450 && top+depth>-1300 &&
      (left<210 && left+width>-180 || top< -520 && left+width>280);
    if(acadiaLedge){nx*=2;nz*=2;}
    const grid=new THREE.PlaneGeometry(width,depth,nx,nz);grid.rotateX(-Math.PI/2);
    const p=grid.attributes.position,n=grid.attributes.normal;
    const step=localBed?1:Math.max(acadiaLedge?1.4:dixville?1.1:4,Math.min(22,width/nx*.7));
    for(let i=0;i<p.count;i++){
      const x=p.getX(i)+left+width/2,z=p.getZ(i)+top+depth/2;
      let height=elevation(x,z,false);
      if(acadiaLedge){
        // Odd edge vertices lie halfway along a neighbour's original segment.
        // Snap those to that segment so the 2 m cliff never cracks at a 4 m tile.
        const col=i%(nx+1),row=Math.floor(i/(nx+1));
        if((col===0||col===nx) && row%2===1)
          height=(elevation(x,z-depth/nz,false)+elevation(x,z+depth/nz,false))*.5;
        else if((row===0||row===nz) && col%2===1)
          height=(elevation(x-width/nx,z,false)+elevation(x+width/nx,z,false))*.5;
      }
      p.setXYZ(i,x,height,z);
      // A low sun turns each terrace lip on the lawns into a ruled line of
      // light. Round the normals there; the ground itself stays as surveyed.
      const lip=dixville?Math.max(step,5.5*Math.min(1,4*Math.max(0,1-Math.hypot((x+420)/560,(z+400)/420)))):step;
      const dx=elevation(x-lip,z)-elevation(x+lip,z),dz=elevation(x,z-lip)-elevation(x,z+lip),inv=1/Math.hypot(dx,2*lip,dz);
      n.setXYZ(i,dx*inv,2*lip*inv,dz*inv);
    }
    const otterCut=otterPatch?.refineTile(THREE,grid,nx,nz,elevation);
    fallsBoundary?.observe(left,top,width,depth,nx,nz,grid);
    shoreDetail?.terrainEdges(grid,localBed);
    if(!localBed)castleBoundary?.collect(grid,left,top,width,depth,nx,nz);
    const mountCut=!mountMajorTile&&mountMajorFocus?.refine(grid,left,top,width,depth,nx,nz);
    if(mountCut)mountMajorTile=mountCut;
    const refined=!localBed&&!otterCut&&!mountCut&&scene.userData.flightGround?.refine(THREE,grid,elevation,nx,nz);
    if(!refined&&window.aerieTerrainIndices&&!localBed&&!otterCut&&!mountCut){
      const reduced=window.aerieTerrainIndices?.forGrid(region,left,top,nx,nz,grid);
      if(reduced)distantTiles.push({left,top,right:left+width,bottom:top+depth,grid,native:grid.index,reduced});
    }
    grid.computeBoundingSphere();
    const mesh=new THREE.Mesh(grid,terrain);
    mesh.userData.reliefBase=true;
    mesh.userData.terrainCaster=true;
    if(otterCut){mesh.name='Otter Cliff · surveyed NOAA ledges';worldOtterMetadata=grid.userData.otterSurvey;}
    scene.add(mesh);
    if(localBed)brookMeshes.push(mesh);
  }
  function subdivide(left,top,right,bottom,step){
    const w=right-left,d=bottom-top;
    const piecesX=Math.ceil(w/(step*145)),piecesZ=Math.ceil(d/(step*145));
    for(let y=0;y<piecesZ;y++)for(let x=0;x<piecesX;x++)patch(left+x*w/piecesX,top+y*d/piecesZ,w/piecesX,d/piecesZ,Math.ceil(w/piecesX/step),Math.ceil(d/piecesZ/step));
  }
  function ring(a,b,step,cx=0,cz=0,insets=[]){
    const edges=[-b,cx-a,cx+a,b],rows=[-b,cz-a,cz+a,b];
    for(let j=0;j<3;j++)for(let i=0;i<3;i++)if(i!==1||j!==1){
      let areas=[[edges[i],rows[j],edges[i+1],rows[j+1]]];
      for(const [x0,z0,x1,z1] of insets)areas=areas.flatMap(([l,t,r,b])=>{
        const u=Math.max(l,x0),v=Math.max(t,z0),w=Math.min(r,x1),q=Math.min(b,z1);
        if(w<=u||q<=v)return [[l,t,r,b]];
        return [[l,t,r,v],[l,q,r,b],[l,v,u,q],[w,v,r,q]].filter(([a,b,c,d])=>a<c&&b<d);
      });
      for(const area of areas)subdivide(...area,step);
    }
  }
  const maineGround=uplands?texture('moosehead-bank-ground.webp'):null;
  const streamWoodland=uplands&&localDEM?.woodland?texture('cold-stream-woodland.webp'):null;
  if(uplands)uplands.add(THREE,scene,ranges,texture('moosehead-horizon.webp'),sun,color,texture('moosehead-bays.webp'),maineGround,localDEM,streamWoodland,bankSurveys);
  else ring(h,farH,Math.max(32,farH/570),0,0,waterfront?.rects||fjordRects);
  lucknow?.addGround(scene,terrain,preLucknowElevation,texture);
  if(waterfront)for(const area of waterfront.rects)subdivide(...area,4.5);
  const core=tight?1450:h;
  if(fjordRects.length){
    // The Bowen cataract crosses the edge of the main 11 km land survey.
    // Share one continuous mesh at the confluence of the radar and shoreline grids.
    const cuts=axis=>[...new Set([-h,h,...fjordRects.flatMap(a=>[clamp(a[axis],-h,h),clamp(a[axis+2],-h,h)])])].sort((a,b)=>a-b);
    const xs=cuts(0),zs=cuts(1);
    for(let j=1;j<zs.length;j++)for(let i=1;i<xs.length;i++){
      const x=(xs[i-1]+xs[i])*.5,z=(zs[j-1]+zs[j])*.5;
      if(!fjordRects.some(a=>x>a[0]&&z>a[1]&&x<a[2]&&z<a[3]))subdivide(xs[i-1],zs[j-1],xs[i],zs[j],17.2);
    }
    fjordRects.forEach((r,i)=>subdivide(...r,fjordSurveys[i].step));
  }else if(cityGrid){
    // Subdivide the two lidar areas independently within the continuous valley.
    const detailAreas=[[focusX,focusZ],[cityX,cityZ]];
    const cuts=axis=>[-h,...detailAreas.flatMap(center=>[center[axis]-core,center[axis]+core]),h].sort((a,b)=>a-b);
    const xs=cuts(0),zs=cuts(1);
    for(let j=1;j<zs.length;j++)for(let i=1;i<xs.length;i++){
      const left=xs[i-1],top=zs[j-1],width=xs[i]-left,depth=zs[j]-top;
      if(width<=0||depth<=0)continue;
      const detailed=detailAreas.some(([x,z])=>Math.abs(left+width/2-x)<core&&Math.abs(top+depth/2-z)<core);
      subdivide(left,top,xs[i],zs[j],detailed?5:19);
    }
  }else if(notchSurveys.length){
    // Share edges with the larger DEM. The gorge and the narrow waterfall beds
    // have enough survey points to hold their shape on the closest flybys.
    const cuts=a=>[...new Set([-h,-core,core,h,...(tableHeight?(a==='x'?[-256,256]:[128,512]):[]),...notchSurveys.flatMap(r=>[r[a]-r.half,r[a]+r.half])])].sort((a,b)=>a-b);
    const east=cuts('x'),south=cuts('z');
    for(let j=1;j<south.length;j++)for(let i=1;i<east.length;i++){
      const x=(east[i-1]+east[i])*.5,z=(south[j-1]+south[j])*.5;
      if(tableHeight&&x>-256&&x<256&&z>128&&z<512)continue;
      const steps=notchSurveys.filter(a=>Math.abs(x-a.x)<a.half&&Math.abs(z-a.z)<a.half).map(a=>a.step);
      const step=steps.length?Math.min(...steps):(Math.max(Math.abs(x),Math.abs(z))<core?4:12);
      subdivide(east[i-1],south[j-1],east[i],south[j],step);
    }
  }else{
    if(tight)ring(core,h,h/320,focusX,focusZ);
    const fineCoast=coastGeodata?.terrainBounds;
    for(let j=0;j<8;j++)for(let i=0;i<8;i++){
      const x=focusX-core+i*core/4,z=focusZ-core+j*core/4,side=core/4;
      const nx=fineCoast&&x<fineCoast[2]&&x+side>fineCoast[0]&&z<fineCoast[3]&&z+side>fineCoast[1]?
        (tight?182:160):(tight?91:80);
      patch(x,z,side,side,nx,nx);
    }
  }
  if(localDEM){
    const {x,z,half}=localDEM;
    for(let j=-1;j<1;j++)for(let i=-1;i<1;i++)patch(x+i*half,z+j*half,half,half,half,half,true);
  }
  // Periodic cellular foam film. The two closest irregular bubble centres define
  // each membrane; bake it once so a low shore pass needs only filtered samples.
  function foamTexture(){
    const cells=19,size=256,points=[],film=new Uint8Array(size*size);
    let seed=4213;
    function random(){seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296;}
    for(let i=0;i<cells*cells;i++)points.push([.12+.76*random(),.12+.76*random()]);
    for(let y=0;y<size;y++)for(let x=0;x<size;x++){
      const fx=(x+.5)*cells/size,fy=(y+.5)*cells/size,ix=Math.floor(fx),iy=Math.floor(fy);
      let a=4,b=4;
      for(let j=iy-1;j<=iy+1;j++)for(let i=ix-1;i<=ix+1;i++){
        const point=points[(j+cells)%cells*cells+(i+cells)%cells];
        const dx=i+point[0]-fx,dy=j+point[1]-fy,d=dx*dx+dy*dy;
        if(d<a){b=a;a=d;}else b=Math.min(b,d);
      }
      film[y*size+x]=Math.round(255*(1.-smoothstep(Math.sqrt(b)-Math.sqrt(a),.024,.19)));
    }
    const map=new THREE.DataTexture(film,size,size,THREE.RedFormat);
    map.wrapS=map.wrapT=THREE.RepeatWrapping;map.minFilter=THREE.LinearMipmapLinearFilter;
    map.magFilter=THREE.LinearFilter;map.generateMipmaps=true;map.needsUpdate=true;return map;
  }
  fallsBoundary?.seal();
  const clock={value:0};let water=null,shoreFloor=null,berteRocks=null;
  const reinevatnet=reineWall?window.makeReinevatnet(THREE,scene,texture,skyMap,sun,clock):null;
  // A short advancing sheet and a longer damp interval share the same packet
  // phases as the waves just offshore. Keep the wetting below the swash limit.
  const exposure=acadia?.70:region==='lofoten'?.55:region==='milford'?.37:.06;
  const saltFoam=exposure>.1?foamTexture():null;
  const shoreSand=shoreDetail?texture('shore-sand.webp',true):null;
  if(shoreDetail){
    Object.assign(terrain.uniforms,shoreDetail.uniforms,{shoreTime:clock,shoreExposure:{value:exposure},
      bankMaterial:{value:texture('shore-cobble.webp',true)}});
    terrain.fragmentShader=shoreOptics+'\nuniform float shoreTime,shoreExposure;uniform sampler2D bankMaterial;\n'+terrain.fragmentShader.replace('/* canopy transmission */', `
      if(wp.y<shoreLevel+3.5 && d<260.){
        vec2 local=coastDistance(xz).xy;
        float above=wp.y-shoreLevel;
        // A lake bank is not a beach of one width: turf and roots reach the
        // water in places, gravel bars open in others.
        float shoreLakeBank=1.-smoothstep(.10,.35,shoreExposure);
        float shoreBarWidth=mix(1.,.08+1.25*smoothstep(.30,.78,.7*shoreBankGrain(xz*.047)+.3*shoreBankGrain(xz*.21+5.3)),shoreLakeBank);
        float shoreRagged=shoreLakeBank*(shoreBankGrain(xz*.93+2.1)-.5);
        float strip=(1.-smoothstep(1.3*shoreBarWidth,5.5*shoreBarWidth,local.x+1.3*shoreRagged))
                   *(1.-smoothstep(.32*shoreBarWidth,2.4*shoreBarWidth,above+.22*shoreRagged));${dixville?`
        strip*=.18; // Gloriette's margin is drawn with the resort grounds.`:''}${acadia?`
        strip*=1.-.93*ottRock;`:''}
        if(strip*local.y>.006){
          vec2 uv=xz*.47;
          vec3 scanA=texture2D(bankMaterial,uv).rgb;
          vec3 scanB=texture2D(bankMaterial,vec2(uv.x*.83+uv.y*.56,uv.y*.83-uv.x*.56)*.69+.31).rgb;
          float blend=.35+.21*sin(xz.x*.23+xz.y*.14);
          vec3 beachColor=pow(mix(scanA,scanB,blend),vec3(2.2));
          float shade=.52+.60*max(0.,dot(normal,sun))*sunlit+.21*skyView;
          // Lake cobble is silted and lichened, far darker than beach sand.
          beachColor*=mix(vec3(1.),vec3(.66,.62,.54)*(.7+.6*shoreBankGrain(xz*1.7)),shoreLakeBank);
          c=mix(c,beachColor*shade,strip*local.y*(1.-smoothstep(100.,260.,d))*
                    .85);
        }
        // The submerged margin seen through the film: wet stone is darker, and
        // the water over it takes red first, as the lake surface does further out.
        c*=mix(vec3(1.),.62*exp(-max(0.,-above)*vec3(1.15,.60,.92)),shoreLakeBank*smoothstep(-.015,.025,-above));
        float zone=mix(.86,4.2,shoreExposure);
        if(local.y>.0 && local.x<zone*1.25){
          float t=shoreTime*.65,wave=shoreClock(xz,t,shoreExposure),packet=shoreGroup(xz,t);
          float reach=zone*(.22+.78*packet)*(.57+.43*sin(wave));
          float front=1.-smoothstep(reach-.20,reach+.20,local.x);
          float heightLimit=mix(.13,.72,shoreExposure)*(.55+.45*packet);
          float wet=local.y*(1.-smoothstep(heightLimit*.45,heightLimit,above))*(1.-smoothstep(100.,160.,d));
          float damp=(1.-smoothstep(.25,zone*1.25,local.x))*(.66+.20*sin(wave-.85));
          float shoreDry=1.-shoreLakeBank*smoothstep(-.015,.025,-above);
          c*=1.-wet*(.21*damp+.24*front)*(1.-.75*shoreLakeBank)*shoreDry;
          // Capillary water keeps a dark, ragged strip above a quiet lake even
          // between washes. Surf beaches already darken with each wave above.
          float soakEdge=local.x+.9*(shoreBankGrain(xz*1.9)-.5)+.5*(shoreBankGrain(xz*.37)-.5)+2.2*above;
          // The enclosing test stops at 1.25 zones, so fade out before it.
          float soak=local.y*(1.-smoothstep(.12,.75,soakEdge))*(1.-smoothstep(zone*.85,zone*1.22,local.x))
                     *(1.-smoothstep(.16,.42,above))*(1.-smoothstep(.10,.35,shoreExposure))*(1.-smoothstep(130.,240.,d));
          c*=1.-soak*shoreDry*vec3(.34,.32,.30);
          float glancing=pow(1.-clamp(dot(normal,viewDir),0.,1.),3.);
          c=mix(c,vec3(.17,.24,.28)*(.64+.36*skyView),wet*front*(.06+.28*glancing)*(1.-.85*shoreLakeBank));
        }
      }
      /* canopy transmission */`);
  }
  berteShore?.shade(terrain);
  if(region==='moosehead'&&shoreDetail){
    // Four ground photographs share the shelf's existing sampler, including
    // on the measured Kineo mesh where texture units are limited.
    terrain.uniforms.bankMaterial.value.dispose();
    terrain.uniforms.bankMaterial.value=maineGround;
    terrain.fragmentShader=terrain.fragmentShader.replace('uniform sampler2D bankMaterial;', `uniform sampler2D bankMaterial;
      vec3 maineGround(vec2 phase,vec2 tile){
        vec2 repeatUV=1.-abs(2.*fract(.5*phase)-1.);
        return texture2D(bankMaterial,.5*(tile+.011+.978*repeatUV)).rgb;
      }`)
      .replace('texture2D(bankMaterial,uv).rgb','maineGround(uv,vec2(0.,0.))')
      .replace('texture2D(bankMaterial,vec2(uv.x*.83+uv.y*.56,uv.y*.83-uv.x*.56)*.69+.31).rgb','maineGround(vec2(uv.x*.83+uv.y*.56,uv.y*.83-uv.x*.56)*.69+.31,vec2(1.,0.))')
      .replace('if(wp.y<shoreLevel+3.5 && d<260.){',`
        if(wp.y>shoreLevel-.55 && wp.y<shoreLevel+24. && d<430.){
          float above=wp.y-shoreLevel;
          vec2 bank=coastDistance(xz).xy;
          float shoreReach=(1.-smoothstep(6.,32.,bank.x))*bank.y;
          float soilWeight=(1.-smoothstep(16.,24.,above))*smoothstep(.36,.76,normal.y)
                           *(1.-smoothstep(245.,430.,d))*(.47+.53*shoreReach);
          if(soilWeight>.015){
            float standNoise=fieldGrain(xz*.054+vec2(18.6,-9.));
            vec2 phaseA,phaseB;float phase;fieldCoordinates(xz,phaseA,phaseB,phase);
            // Rotate two independent grain fields. Their continuous blend avoids
            // the square repeat that would otherwise track an eagle over the shore.
            vec3 duff=mix(maineGround(phaseA*.238,vec2(1.,1.)),maineGround(phaseB*.238,vec2(1.,1.)),phase);
            vec3 till=mix(maineGround(phaseA*.39+.42,vec2(0.,1.)),maineGround(phaseB*.39+.42,vec2(0.,1.)),phase);
            vec3 gravel=maineGround(mat2(.90,.436,-.436,.90)*xz*.43,vec2(1.,0.));
            float litter=smoothstep(1.1,7.8,above+standNoise*3.)*(.64+.36*woody);
            vec3 floorColor=mix(mix(gravel,till,smoothstep(.07,1.55,above+standNoise-.46)),duff,litter);
            vec3 light=(vec3(.52,.61,.70)*(.80+.20*skyView)+vec3(1.13,.99,.78)*(.12+.92*incidence)*sunlit);
            c=mix(c,pow(floorColor,vec3(2.2))*light,soilWeight*.95);
          }
        }
        if(wp.y<shoreLevel+3.5 && d<260.){`);
  }
  if(settings.water!==undefined){
    // Crater Lake is a hanging caldera. Its mesh stops at the inside of the rim.
    let g;
    if(survey.shore?.length){
      const vec=([x,z])=>new THREE.Vector2(x,-z);
      // The traced Surry reservoir polygon steps along its 3 m source cells.
      // At the dam toe its dry-side edge sometimes stops over submerged
      // terrain. Give this draw alone less than one cell of overlap so the
      // existing measured slope occludes the pool at the physical wetline.
      const renderedShore=region==='surry'?survey.shore.map(([x,z])=>{
        if(x< -988||x> -655||z< -2702||z> -2673)return [x,z];
        const advance=2.5*smoothstep(x,-988,-940)*(1-smoothstep(x,-719,-655));
        return [x,z+advance];
      }):survey.shore;
      const outline=new THREE.Shape(renderedShore.map(vec));
      for(const hole of survey.shoreHoles||[]){
        const wetEdge=waterfront?window.makeWinnipesaukeeWaterfront.wetMargin(hole):hole;
        outline.holes.push(new THREE.Path(wetEdge.map(vec)));
      }
      g=new THREE.ShapeGeometry(outline);
    }else{
      // Two triangles spanning 43 km lose depth precision when clipped at
      // the eagle's near plane. Shorter coplanar spans keep the fjord's
      // waterline attached to the granite. At Thunder Hole they also keep
      // the lower surface from cutting diagonally through the 4 m surf grid.
      const divisions=region==='lofoten'||acadia?64:1;
      g=new THREE.PlaneGeometry(farH*2.4,farH*2.4,divisions,divisions);
    }
    const waterColors={acadia:0x101c29,moosehead:0x25505c,winnipesaukee:0x20505e,surry:0x2b2a1f,crater:0x0a3977,milford:0x163d49,lofoten:0x215364};
    water=new Water(g,{textureWidth:1024,textureHeight:512,waterNormals:texture('waternormals.jpg',true),sunDirection:sun,waterColor:waterColors[region]??settings.sea,fog:true});
    Object.assign(water.material.uniforms,{
      shoreTexel:{value:1/(surry?2048:dixville?768:region==='labrador'?640:1024)},
      shoreField:{value:berteShore?berteShore.field(THREE,loader,'atlas-labrador-shore.webp',h*2):texture('atlas-'+region+'-shore.webp')},terrainLight:{value:terrainLight},
      pebbles:{value:texture('shore-pebbles.webp',true)},basinSpan:{value:h*2},
      oceanSurf:{value:acadia?.15:region==='lofoten'?.24:region==='milford'?.09:0},seaState:{value:acadia?1.38:region==='lofoten'?1.28:surry?.14:dixville?.30:newEngland?.87:.94},
      // Gloriette's bed is dark mountain silt, so its shallows are not sandy.
      rockyBed:{value:dixville?-1.1:newEngland?1:.75},lakeGlancingFilter:{value:region==='winnipesaukee'?1:0}
    });
    Object.assign(water.material.uniforms,shoreDetail.uniforms,{
      shoreExposure:{value:exposure},bedRelief:{value:texture('shore-pebbles-normal.webp',true)},
      bedSand:{value:shoreSand},foamCells:{value:saltFoam}
    });
    if(coastGeodata)coastGeodata.water(water.material);
    waterfront?.applyWater(water.material);
    if(region==='moosehead')window.applyRockwoodRampWater(water.material);
    if(region==='lofoten'||acadia){
      // With a shoulder camera centimetres from the feathers, the sea and
      // low coastal rock can share a depth value several kilometres away.
      // The land shader clips below sea level. Resolve the remaining ties
      // in favor of exposed rock and the moving film of breaking surf.
      water.renderOrder=-500;
      water.material.polygonOffset=true;
      water.material.polygonOffsetUnits=2;
      water.userData.lofotenCoast=region==='lofoten';
    }
    water.rotation.x=-Math.PI/2;water.position.y=settings.water+.16;scene.add(water);
    if(region==='crater')window.applyCleetwoodWater(THREE,water,texture);
    if(survey.shore?.length)shoreFloor=window.joinAtlasShore?.(THREE,scene,{region,survey,elevation,level:water.position.y,terrain,bankSurveys:craterAreas.length?craterAreas:bankSurveys,
      always:berteShore&&((x,z)=>berteShore.free(x,z)>.5)});
    if(berteShore){
      const shelf=shoreFloor;
      berteRocks=berteShore.rocks(THREE,scene,{ground:(x,z)=>Math.max(shelf.ground(x,z),shelf(x,z)),texture});
      shoreFloor=Object.assign((x,z)=>Math.max(shelf(x,z),berteRocks.top(x,z)),{ground:shelf.ground});
    }
  }
  const waterfallViews=new Map();
  const waterfalls=(brook||['milford','yosemite','dixville'].includes(region))?window.makeWaterfallSystem(THREE,scene,{clock,ground:elevation,level:dixville||brook?undefined:water?.position.y,sun,texture,sky:skyMap}):null;
  function chute(name,rail,width,options={}){
    const route=waterfalls.chute(name,rail,width,options),nodes=route.nodes;
    // Focus across the descending column and its splash basin. This anchor
    // is also used by Explore and the authored viewpoints.
    const top=nodes[0],foot=nodes.at(-1),height=(top.floor-foot.floor)*.29+foot.floor;
    let near=foot;for(const p of nodes)if(Math.abs(p.y-height)<Math.abs(near.y-height))near=p;
    const dx=foot.x-top.x,dz=foot.z-top.z,len=Math.hypot(dx,dz)||1;
    waterfallViews.set(name,{x:near.x,z:near.z,y:near.y,dx:dx/len,dz:dz/len,reach:len,brook:!!options.brook});
  }
  if(region==='milford'){
    chute('Stirling Falls',[[-810,-843],[-824,-816],[-831,-785],[-841,-755],[-844,-742],[-845,-737]],14);
    chute('Bowen Falls',[[3313,5578],[3311,5580],[3287,5584],[3264,5590],[3241,5595],[3217,5600],[3206,5602]],21);
    chute('Bowen River outfall',[[3206,5602],[3175,5608],[3137,5617],[3089,5627],[3082,5629]],11);
    waterfallViews.get('Bowen Falls').approach=[2975,5530,3150,5620,48,13,4];
  }
  if(region==='yosemite'){
    chute('Bridalveil Fall',[[-1903,1825],[-1917,1803],[-1969,1744],[-1981,1730]],14);
    // Use the open valley side instead of the generic short tangent toward Cathedral rocks.
    waterfallViews.get('Bridalveil Fall').approach=[-2030,1474,-2052.7744,1571.372104,180.036011,24,2];
    window.addYosemiteFalls(chute,waterfallViews);
  }
  if(dixville)for(const b of window.dixvilleBrooks){
    const width=b.name==='Baby Flume'?2.8:4.1;
    waterfalls.chute('Brook above '+b.name,b.upstream,width*.73,{pool:false});
    chute(b.name,b.rail,width,{pool:true,poolLevel:b.height.at(-1)+.14});
    waterfalls.chute('Brook below '+b.name,b.downstream,width*.86,{pool:false});
  }
  if(brook){
    chute(brook.name,brook.rail,brook.width,{brook:true});
    if(region==='crater')waterfallViews.get(brook.name).approach=[6225,4113,6130,4040,38,-9,6];
    window.makeRegionalBrook(THREE,scene,{brook,elevation,clock,texture,sky:skyMap,sun,region});
  }
  if(!dixville&&!brook)waterfalls?.couple(water);
  let seed=134513;
  const rand=()=>{seed=(Math.imul(1664525,seed)+1013904223)>>>0;return seed/4294967296;};
  const trees=[],firTrees=[],broadTrees=[],cells=new Map(),cellStride=uplands?4096:1024,cell=(x,z)=>(Math.floor(x/50)+500)*cellStride+Math.floor(z/50)+500;
  if(['surry','moosehead','winnipesaukee','labrador','dixville'].includes(region))
    scene.userData.buildingLight=window.makeBuildingLight(THREE,scene,region,skyMap);
  if(cityPark)cityPark.terrain(THREE,scene,terrain,elevation,texture);
  const dam=surry?window.addSurryDam(THREE,scene,{survey,elevation,ground:shoreFloor?.ground||elevation,terrain,texture,sun,sky:skyMap,clock,aerial,half:h}):null;
  const bankHabitat=bankSurveys.length?window.makeLakeHabitat(THREE,scene,region,elevation,settings.water):null;
  const settlement=waterfront?{
    buildings:[...(survey.settlement?.buildings||[]),...waterfront.settlement.buildings],
    piers:[...(survey.settlement?.piers||[]),...waterfront.settlement.piers]
  }:survey.settlement;
  const retainedSettlement=bankHabitat&&settlement?{...settlement,
    buildings:settlement.buildings.filter(([box])=>!bankHabitat.supersedes(box))
  }:settlement;
  // Lakeside draws the town frontage, so it needs to know where the lake edge is.
  if(region==='winnipesaukee'&&retainedSettlement)Object.assign(retainedSettlement,{region,shore:survey.shore,
    // Surveyed banks, islands and the Alton depot already draw their own edge.
    ownShore:(x,z)=>bankSurveys.some(bank=>bank.edge(x,z)>.2)||!!window.makeWinnipesaukeeWaterfront?.islandBed(x,z)||
      Math.hypot(x-5100,z-12000)<420});
  const lightStations=offshore.length===2?window.makeAcadiaLightStations(THREE,scene,elevation,texture,water):null;
  const craterStructures=region==='crater'?window.makeCraterRimSites(THREE,scene,texture,skyMap,elevation):null;
  const footbridge=region==='yosemite'?window.makeYosemiteCreek(THREE,scene,{elevation,texture,sky:skyMap,clock,sun}):null;
  const originalRoof=surry?window.makeKeeneCity(THREE,scene,{survey,height:elevation,sunMask:terrainLight}):
    region==='lofoten'?window.addHamnoyHarbor(THREE,scene,elevation,settings.water):
    retainedSettlement?window.addLakesideBuildings(THREE,scene,retainedSettlement,elevation,settings.water):null;
  lucknow?.addHouse(scene,texture);
  const reineVillage=reineTerrain?window.makeReineHarbor(THREE,scene,elevation,texture):null;
  const reineVessel=reineVillage?window.addReineQuayVessel(THREE,scene,texture,clock):null;
  const roofHeight=lightStations?(x,z)=>lightStations.roof(x,z):craterStructures?(x,z,altitude)=>Math.max(craterStructures.roof(x,z),originalRoof?.(x,z,altitude)??-Infinity):reineVillage?(x,z,altitude)=>Math.max(originalRoof?.(x,z,altitude)??-Infinity,reineVillage.ceiling(x,z),reineVessel?.ceiling(x,z)??-Infinity):bankHabitat?(x,z)=>Math.max(originalRoof?.(x,z)??-Infinity,bankHabitat.roofHeight(x,z)):originalRoof;
  const waterfrontHeight=waterfront?.build(elevation,settings.water,clock,terrain,shoreFloor?.ground||elevation);
  const cabin=survey.cabin?window.addLabradorCabin(THREE,scene,{elevation,height:elevation,surveyGround:!!campSurface,measuredTrees:survey.berteCrowns,waterLevel:settings.water,lakeLevel:settings.water},survey.cabin):null;
  const campPlane=cabin?window.addBerteFloatplane(THREE,scene,{level:settings.water,texture,sky:skyMap,elevation}):null;
  if(dixville)window.finishBalsamsGround(terrain,texture);
  const resort=dixville?window.addDixvilleLandmarks(THREE,scene,survey.sites,elevation,shoreFloor?.ground||elevation):null;
  if(dixville&&shoreFloor)window.addDixvilleShore(THREE,scene,{survey,level:water.position.y,
    ground:(x,z)=>Math.max(shoreFloor.ground(x,z),shoreFloor(x,z)),
    blocked:(x,z)=>resort.clearance(x,z)>water.position.y+.6});
  const birchCover=region==='lofoten'?window.aerieLandClassSampler(region):null;
  function wetGround(x,z,y,margin){
    if(cabert&&y<cabert.at(x,z)+margin)return true;
    if(dixville)return y<settings.water+margin&&inLake(x,z);
    if(!surry)return y<(settings.water??-1000)+margin;
    return (y<settings.water+margin&&inLake(x,z))||Number.isFinite(dam.riverHeight(x,z));
  }
  // The outline and bearing follow the Mount Major orthophoto. The broken
  // courses are an interpretation of Phippen's shelter, including the east
  // entrance, low south opening and bench described by Dave Roberts.
  // https://belknaprangetrails.org/wp-content/uploads/2014/04/Phippens.Hut-REV1.pdf
  function phippenHut(){
    const x=1079.7,z=7405.1,angle=-.398,c=Math.cos(angle),s=Math.sin(angle);
    const point=(u,v,h)=>[x+c*u-s*v,h,z+s*u+c*v];
    const apron=(u,v)=>{const [px,,pz]=point(u,v,0);return elevation(px,pz);};
    const base=apron(0,0),positions=[],colors=[],faces=[],foot=[],tops=[],ground=[];
    let seed=1925;
    const random=()=>((seed=(Math.imul(1664525,seed)+1013904223)>>>0)/4294967296);
    // A second sequence for the broken faces, so the surveyed plan is unmoved.
    let grit=4242;
    const chip=()=>((grit=(Math.imul(1664525,grit)+1013904223)>>>0)/4294967296);
    const mix=(a,b,t)=>[a[0]+(b[0]-a[0])*t,a[1]+(b[1]-a[1])*t,a[2]+(b[2]-a[2])*t];
    const rough=p=>{const n=Math.sin(p[0]*91.7+p[1]*47.3+p[2]*71.9)*43758.5453;return n-Math.floor(n);};
    function tri(p,colour,spot){
      for(let k=0;k<3;k++){
        positions.push(...p[k]);colors.push(...colour);faces.push(...spot[k]);
        foot.push(p[k][1]-elevation(p[k][0],p[k][2]));
      }
    }
    // One block from its bottom, shoulder and top corners. Faces are broken
    // into facets that only ever fall inward, so clearance still holds.
    function block(lo,hi,cap,colour){
      const mid=[0,1,2].map(k=>(lo[0][k]+lo[2][k]+cap[0][k]+cap[2][k])/4);
      const axisU=[c,0,s],axisV=[-s,0,c],along=(p,a)=>(p[0]-mid[0])*a[0]+(p[2]-mid[2])*a[2];
      const half=[Math.max(...lo.map(p=>Math.abs(along(p,axisU)))),(cap[0][1]-lo[0][1])/2,
        Math.max(...lo.map(p=>Math.abs(along(p,axisV))))];
      function worn(p){
        const q=[along(p,axisU),p[1]-mid[1],along(p,axisV)];
        const d=q.map((v,k)=>Math.sign(v)*Math.max(0,Math.abs(v)-Math.max(0,half[k]-.11)));
        const l=Math.hypot(...d);
        if(l<1e-4)return p;
        const sharp=d.filter(v=>Math.abs(v)>.07).length;
        const push=(.004+.030*rough(p)+(sharp>1?.022:0))/l;
        // Ends stay close to their neighbours so the walk along the top is whole.
        const du=-d[0]*push*(half[0]>=half[2]?.35:1),dv=-d[2]*push*(half[0]>=half[2]?1:.35);
        return [p[0]+c*du-s*dv,p[1]-d[1]*push*.3,p[2]+s*du+c*dv];
      }
      function sheet(a,b,d,e,nu,nv,joint){
        const wide=Math.hypot(b[0]-a[0],b[1]-a[1],b[2]-a[2]),tall=Math.hypot(e[0]-a[0],e[1]-a[1],e[2]-a[2]);
        const at=(i,j)=>({p:worn(mix(mix(a,b,i/nu),mix(e,d,i/nu),j/nv)),
          f:joint?[Math.min(i,nu-i)/nu*wide,j/nv*tall]:[9,9]});
        for(let i=0;i<nu;i++)for(let j=0;j<nv;j++){
          const q=[at(i,j),at(i,j+1),at(i+1,j+1),at(i+1,j)];
          const turn=(i+j)%2?[[0,1,2],[0,2,3]]:[[0,1,3],[1,2,3]];
          for(const t of turn)tri(t.map(k=>q[k].p),colour,t.map(k=>q[k].f));
        }
      }
      for(let i=0;i<4;i++){
        const j=(i+1)%4;
        sheet(lo[i],lo[j],hi[j],hi[i],3,2,true);
        sheet(hi[i],hi[j],cap[j],cap[i],3,1,false);
      }
      sheet(cap[0],cap[1],cap[2],cap[3],3,3,false);
      // Shaded packing behind the open joints, set deeper than any broken face.
      const inner=(p,y)=>{
        const u=along(p,axisU),v=along(p,axisV);
        const du=Math.sign(u)*Math.max(0,Math.abs(u)-.085),dv=Math.sign(v)*Math.max(0,Math.abs(v)-.085);
        return [mid[0]+c*du-s*dv,y,mid[2]+s*du+c*dv];
      };
      const down=lo.map(p=>inner(p,p[1]-.08)),up=cap.map((p,i)=>inner(lo[i],p[1]-.10));
      const shade=colour.map(v=>v*.44),none=[[0,0],[0,0],[0,0]];
      for(let i=0;i<4;i++){
        const j=(i+1)%4;
        tri([down[i],up[i],up[j]],shade,none);tri([down[i],up[j],down[j]],shade,none);
      }
      tri([up[0],up[2],up[1]],shade,none);tri([up[0],up[3],up[2]],shade,none);
    }
    function stone(u,v,w,d,y,h,tone){
      const top=h+.018+.056*random(),lip=Math.min(.068,.16*w,.14*d);
      const ring=(r,at)=>[[-1,-1],[1,-1],[1,1],[-1,1]].map(([a,b])=>
        point(u+a*(w*.5-r-.035*random()),v+b*(d*.5-r-.035*random()),at-.025*random()));
      const lo=ring(.012,y-.039),hi=ring(0,top-lip),cap=ring(lip,top);
      // No two corners of a field stone match. Pull them inward only.
      for(let i=0;i<4;i++){
        const inU=(i===0||i===3?1:-1)*chip()*(w>=d?.2:1),inV=(i<2?1:-1)*chip()*(w>=d?1:.2);
        const side=Math.min(.038,.1*d,.1*w),fall=chip()<.3?.04*chip():.01*chip();
        for(const [r,sink] of [[lo,0],[hi,fall],[cap,fall]]){
          r[i][0]+=(c*inU-s*inV)*side;r[i][2]+=(s*inU+c*inV)*side;r[i][1]-=sink;
        }
      }
      // The longest runs are two rough stones.
      const alongU=w>=d,long=Math.max(w,d),cuts=[0];
      if(long>.81&&chip()<.5)cuts.push(.40+.20*chip());
      cuts.push(1);
      // Corners run (-,-), (+,-), (+,+), (-,+) in the wall's own axes.
      const slice=(r,a,b)=>alongU?[mix(r[0],r[1],a),mix(r[0],r[1],b),mix(r[3],r[2],b),mix(r[3],r[2],a)]:
        [mix(r[0],r[3],a),mix(r[1],r[2],a),mix(r[1],r[2],b),mix(r[0],r[3],b)];
      for(let n=1;n<cuts.length;n++){
        const gap=-.022/long,a=cuts[n-1]+(n>1?gap:0),b=cuts[n]-(n<cuts.length-1?gap:0);
        const drop=.018*chip(),deeper=.02+.04*chip(),warm=chip(),light=.50*tone+.47;
        const k=light*(.62+.78*chip());
        const colour=warm<.24?[k*1.14,k*1.01,k*.84]:warm<.44?[k*.82,k*.82,k*.80]:[k*1.07,k*1.01,k*.91];
        const part=(r,dy)=>slice(r,a,b).map(p=>[p[0],p[1]+dy,p[2]]);
        block(part(lo,-deeper),part(hi,-drop),part(cap,-drop),colour);
      }
      tops.push([u,v,w/2,d/2,top]);
      if(lo[0][1]<apron(u,v)+.12)ground.push([u,v,w/2,d/2]);
    }
    function course(alongX,fixed,a,b,row){
      const count=Math.max(1,Math.round((b-a)/(.57+.27*random())));
      let start=a;
      for(let i=0;i<count;i++){
        const end=i===count-1?b:a+(b-a)*(i+.81+.38*random())/count;
        const mid=(start+end)/2,span=end-start+.03,depth=.47+.082*random();
        const u=alongX?mid:fixed,v=alongX?fixed:mid;
        const y=base+.28*row;
        stone(u,v,alongX?span:depth,alongX?depth:span,row?y:Math.min(y,apron(u,v))-.66,
          y+.28,.24+.27*random());
        start=end;
      }
    }
    for(let row=0;row<7;row++){
      course(true,-2.48,-2.22,row<6?2.22:1.21,row);
      course(false,-1.97,-2.24,row<4?2.24:row<6?1.28:-.83,row);
      if(row<6)course(false,1.97,-2.24,-.55,row);
      if(row<3)course(false,1.97,.64,2.24,row);
      if(row<2)course(true,2.48,-2.22,2.22,row);
      else if(row<4){
        course(true,2.48,-2.22,-.67,row);
        course(true,2.48,.77,2.22,row);
      }
    }
    course(true,-1.94,-1.64,1.04,0);
    for(const [u,v] of [[-2.49,1.83],[-2.79,2.47],[1.54,2.93],[1.07,3.12],
      [.62,2.92],[-1.52,2.96],[2.48,1.9],[2.67,1.31],[1.29,1.9]]){
      const y=apron(u,v);
      stone(u,v,.45+.24*random(),.33+.15*random(),y-.37,y+.15+.17*random(),.22+.21*random());
    }
    const geometry=new THREE.BufferGeometry();
    geometry.setAttribute('position',new THREE.Float32BufferAttribute(positions,3));
    geometry.setAttribute('color',new THREE.Float32BufferAttribute(colors,3));
    geometry.setAttribute('hutJoint',new THREE.Float32BufferAttribute(faces,2));
    geometry.setAttribute('hutRise',new THREE.Float32BufferAttribute(foot,1));
    geometry.computeVertexNormals();
    const material=new THREE.MeshStandardMaterial({vertexColors:true,roughness:.96});
    // Bare rock: no sky glaze or wall scan from the building pass.
    Object.assign(material.userData,{dryStone:true,plainFinish:true});
    material.onBeforeCompile=shader=>{
      shader.vertexShader='attribute vec2 hutJoint;attribute float hutRise;varying vec3 hutPoint;varying vec3 hutGap;varying float hutUp;\n'+
        shader.vertexShader.replace('#include <begin_vertex>',`#include <begin_vertex>
        hutPoint=transformed-vec3(${x.toFixed(2)},${base.toFixed(2)},${z.toFixed(2)});
        hutGap=vec3(hutJoint,hutRise);hutUp=normal.y;`);
      shader.fragmentShader=`varying vec3 hutPoint;varying vec3 hutGap;varying float hutUp;
        float hutCell(vec3 p){p=fract(p*.3183099+vec3(.11,.17,.13));p*=17.;return fract(p.x*p.y*p.z*(p.x+p.y+p.z));}
        float hutNoise(vec3 p){vec3 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);
          return mix(mix(mix(hutCell(i),hutCell(i+vec3(1,0,0)),f.x),mix(hutCell(i+vec3(0,1,0)),hutCell(i+vec3(1,1,0)),f.x),f.y),
            mix(mix(hutCell(i+vec3(0,0,1)),hutCell(i+vec3(1,0,1)),f.x),mix(hutCell(i+vec3(0,1,1)),hutCell(i+vec3(1,1,1)),f.x),f.y),f.z);}
        `+shader.fragmentShader.replace('#include <color_fragment>',`#include <color_fragment>
        float hutSpan=max(1e-4,length(fwidth(hutPoint)));
        float hutNear=1.-smoothstep(.012,.045,hutSpan),hutMid=1.-smoothstep(.05,.16,hutSpan);
        float hutBroad=hutNoise(hutPoint*3.1),hutMottle=hutNoise(hutPoint*10.7+5.);
        float hutFine=hutNoise(hutPoint*34.),hutSpeck=hutNoise(hutPoint*61.+7.);
        {
          vec3 rock=diffuseColor.rgb;
          rock*=1.+(hutBroad-.5)*.55+(hutMottle-.5)*.55*hutMid;
          // Mica and feldspar.
          rock*=1.-.36*smoothstep(.70,.84,hutFine)*hutNear;
          rock+=vec3(.20,.18,.15)*smoothstep(.70,.84,hutSpeck)*hutNear;
          float top=smoothstep(.25,.85,hutUp);
          // Pale crusts, black rock tripe and a little rusty staining.
          float crust=smoothstep(.57,.64,.62*hutNoise(hutPoint*4.3+31.)+.38*hutNoise(hutPoint*14.+3.));
          rock=mix(rock,vec3(.34,.37,.27)*(.75+.5*hutFine),crust*(.55+.40*top));
          float tripe=smoothstep(.66,.73,.64*hutNoise(hutPoint*2.2+53.)+.36*hutNoise(hutPoint*8.6));
          rock=mix(rock,vec3(.075,.068,.056),tripe*.66);
          rock=mix(rock,rock*vec3(1.35,.92,.55),smoothstep(.62,.80,hutNoise(hutPoint*1.7+19.))*.45);
          rock*=1.-.22*smoothstep(.52,.80,hutNoise(hutPoint*vec3(8.,1.3,8.)+11.))*(1.-top);
          // Joints and the damp foot of the wall.
          rock*=mix(.32,1.,smoothstep(0.,.065,min(hutGap.x,hutGap.y)));
          rock*=mix(.50,1.,smoothstep(-.03,.42,hutGap.z));
          diffuseColor.rgb=rock;
        }`).replace('#include <normal_fragment_maps>',`#include <normal_fragment_maps>
        {
          float lump=(hutMottle-.5)*.030*hutMid+(hutFine-.5)*.008*hutNear;
          vec3 sx=dFdx(-vViewPosition),sy=dFdy(-vViewPosition),rx=cross(sy,normal),ry=cross(normal,sx);
          float det=dot(sx,rx);
          normal=normalize(abs(det)*normal-sign(det)*(dFdx(lump)*rx+dFdy(lump)*ry));
        }`);
    };
    material.customProgramCacheKey=()=>'phippen-dry-stone-1';
    const hut=new THREE.Mesh(geometry,material);
    hut.name='Mount Major · Phippen’s Hut';
    hut.userData.builtScenery=true;
    hut.userData.terrainCaster=true;
    scene.add(hut);
    // Contact shade on the ledge round the footing.
    const spots=[],shade=[],step=.14,reach=.44;
    const dark=(u,v)=>{
      let near=9;
      for(const [a,b,w,d] of ground)near=Math.min(near,Math.hypot(Math.max(0,Math.abs(u-a)-w),Math.max(0,Math.abs(v-b)-d)));
      const t=Math.min(1,near/reach);return .48*(1-t*t*(3-2*t));
    };
    for(let u=-3.5;u<3.5;u+=step)for(let v=-3.5;v<3.8;v+=step){
      const q=[[u,v],[u,v+step],[u+step,v+step],[u+step,v]].map(([a,b])=>({p:point(a,b,apron(a,b)+.045),a:dark(a,b)}));
      if(!q.some(n=>n.a>0))continue;
      for(const k of [0,1,2,0,2,3]){spots.push(...q[k].p);shade.push(q[k].a);}
    }
    const veil=new THREE.BufferGeometry();
    veil.setAttribute('position',new THREE.Float32BufferAttribute(spots,3));
    veil.setAttribute('hutShade',new THREE.Float32BufferAttribute(shade,1));
    // The finishing passes keep marks in alpha, so darken colour only.
    const contact=new THREE.Mesh(veil,new THREE.ShaderMaterial({transparent:true,depthWrite:false,
      polygonOffset:true,polygonOffsetFactor:-3,polygonOffsetUnits:-4,blending:THREE.CustomBlending,
      blendSrc:THREE.SrcAlphaFactor,blendDst:THREE.OneMinusSrcAlphaFactor,blendSrcAlpha:THREE.ZeroFactor,blendDstAlpha:THREE.OneFactor,
      vertexShader:'attribute float hutShade;varying float veil;void main(){veil=hutShade;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
      fragmentShader:'varying float veil;void main(){if(veil<.004)discard;gl_FragColor=vec4(.006,.006,.008,veil);}'}));
    contact.name='Mount Major · hut footing shade';
    contact.renderOrder=2;
    // Shade is not a surface to land on.
    contact.raycast=()=>{};
    hut.add(contact);
    return {
      contains:(px,pz)=>Math.abs(px-x)<4.5&&Math.abs(pz-z)<4.5,
      clearance(px,pz){
        if(Math.abs(px-x)>5||Math.abs(pz-z)>5)return -Infinity;
        const u=(px-x)*c+(pz-z)*s,v=(pz-z)*c-(px-x)*s;
        let y=-Infinity;
        for(const [a,b,w,d,top] of tops)if(Math.abs(u-a)<=w&&Math.abs(v-b)<=d)y=Math.max(y,top);
        return y;
      }
    };
  }
  const hut=region==='winnipesaukee'?phippenHut():null;
  function plant(tree,isFir,measuredBank=false){
    if(hut?.contains(tree.x,tree.z)||window.parkBuildingAt?.(region,tree.x,tree.z))return;
    if(craterStructures&&window.rimVillagePaving?.(tree.x,tree.z))return;
    if(lucknow?.noTree(tree.x,tree.z))return;
    if(mountMajorTile&&!tree.measuredMajor&&mountMajorFocus.summit.crowded(tree.x,tree.z,tree.seed))return;
    if(footbridge?.contains(tree.x,tree.z)&&!tree.observedCreek)return;
    if((reineTerrain?.edge(tree.x,tree.z)>.2||reineWall?.edge(tree.x,tree.z)>.2)&&!tree.measuredReine)return;
    if(cityPark?.ownsCanopy(tree.x,tree.z)&&!tree.observedRiverPark)return;
    if(craterAreas.length&&!tree.measuredCrater){
      const site=craterAreaAt(tree.x,tree.z);
      if(site&&site!==castleArea&&site.edge(tree.x,tree.z)>.40)return;
    }
    if(bankHabitat&&!measuredBank&&bankHabitat.ownsTree(tree.x,tree.z))return;
    if(acadia&&window.acadiaSandOpening(tree.x,tree.z))return;
    if(cabert&&!tree.measuredCabert&&cabert.ownsCrowns(tree.x,tree.z))return;
    if(survey.inBerteCanopy&&!tree.measuredBerte&&survey.inBerteCanopy(tree.x,tree.z))return;
    if(acadia&&window.thunderHoleBareLedge(tree.x,tree.z))return;
    // Heath and coastal grass are green in the imagery too. Only mapped tree
    // cover supports tall birch crowns; the habitat layer supplies low scrub.
    if(birchCover&&!tree.measuredReine){
      if(birchCover(tree.x,tree.z)!==1)return;
      const grade=Math.hypot(elevation(tree.x+7,tree.z)-elevation(tree.x-7,tree.z),
        elevation(tree.x,tree.z+7)-elevation(tree.x,tree.z-7))/14;
      if(grade>1.13)return;
      const stature=1-.36*smoothstep(grade,.48,1.10)-.22*smoothstep(tree.y,185,325);
      tree.height*=stature;tree.width*=stature;
    }
    if(reineVillage?.blocks(tree.x,tree.z)||waterfalls?.inChute(tree.x,tree.z,tree.width))return;
    if(resort?.inClearing(tree.x,tree.z,tree.observedBalsams)||dam?.onDam(tree.x,tree.z)||cabin?.inClearing(tree.x,tree.z))return;
    if(Number.isFinite(roofHeight?.(tree.x,tree.z))||Number.isFinite(waterfrontHeight?.(tree.x,tree.z)))return;
    // A surveyed crown patch can be wider than the tree is tall. Drawn as one
    // hardwood that is a flat umbrella, so hold it to a rounded oval.
    if(!isFir&&tree.height>=5)tree.width=Math.min(tree.width,tree.height*(.74+.14*(tree.seed??.5)));
    tree.conifer=isFir;
    trees.push(tree);(isFir?firTrees:broadTrees).push(tree);
    const id=cell(tree.x,tree.z);if(!cells.has(id))cells.set(id,[]);cells.get(id).push(tree);return true;
  }
  lightStations?.plant(plant);
  footbridge?.plant(plant);
  bankHabitat?.plantCrowns(plant);
  if(craterStructures)for(const site of Object.values(window.craterRimSurvey))for(const [x,z,height,width] of site.trees){
    const area=craterAreaAt(x,z);if(!area||area.edge(x,z)<=.40||craterStructures.managed(x,z))continue;
    plant({x,z,y:elevation(x,z),height,width,seed:((x*.618034+z*.381966)%1+1)%1,measuredCrater:true},true);
  }
  cityPark?.plantCrowns(plant,elevation);
  if(cabert)for(const tree of cabert.crowns){tree.y=elevation(tree.x,tree.z);plant(tree,true);}
  const reineCrowns=reineTerrain?[...window.aerieReineHarbor.crowns,...(window.aerieReinevatnet?.crowns||[])]:[];
  for(const [x,z,height,width] of reineCrowns){
    plant({x,z,y:elevation(x,z),height,width,seed:((x*.618034+z*.381966)%1+1)%1,measuredReine:true},false);
  }
  if(localDEM){
    const crowns=unpack(localDEM.crowns);
    for(let i=0;i<crowns.length;i+=5){
      const x=localDEM.x+crowns[i]*.5,z=localDEM.z+crowns[i+1]*.5;
      plant({x,z,y:elevation(x,z),height:crowns[i+2]/8,width:crowns[i+3]/8,seed:(i*.618034)%1},!!crowns[i+4]);
    }
  }
  for(const a of fjordSurveys){
    const crowns=unpack(a.crowns);
    for(let i=0;i<crowns.length;i+=4){const x=a.x+crowns[i]*.5,z=a.z+crowns[i+1]*.5;
      plant({x,z,y:elevation(x,z),height:crowns[i+2]/8,width:crowns[i+3]/8,seed:(i*.618034)%1},false);}
  }
  for(const tree of ship?.trees||[])plant(tree,true);
  for(const measured of survey.berteCrowns||[]){
    plant({...measured,y:elevation(measured.x,measured.z)},true);
  }
  for(const tree of cabin?.campTrees||[])plant(tree,true);
  if(mountMajorTile)for(const [x,z,height,width,evergreen] of mountMajorFocus.summit.trees)
    plant({x,z,y:elevation(x,z),height,width,seed:((x*.618034+z*.381966)%1+1)%1,measuredMajor:true},evergreen);
  for(const tree of resort?.lawnTrees||[])plant(tree,tree.conifer??true);
  const crownPoints=region==='yosemite'?window.yosemiteCanopy:dixville?window.dixvilleCanopy:survey.crownPoints;
  if(crownPoints){
    const records=bytes(crownPoints),view=new DataView(records.buffer);
    for(let off=0;off<records.length;off+=8){
      // Yosemite's crown survey covers the entire range, in the main grid coordinates.
      const x=(region==='yosemite'?0:focusX)+view.getInt16(off,true),z=(region==='yosemite'?0:focusZ)+view.getInt16(off+2,true);
      const species=records[off+6];
      if(dixville&&[[0,0],[3,0],[-3,0],[0,3],[0,-3]].every(([a,b])=>inLake(x+a,z+b)))continue;
      plant({x,z,y:elevation(x,z),width:records[off+4]/8,height:records[off+5]/4,species,seed:records[off+7]/255},species===4);
    }
  }
  const cityTrees=surry?[...window.KEENE_CITY.trees,...(window.keeneCurbTrees||[])]:null;
  for(const [x,z,height,width,seed] of cityTrees||[])
    plant({x,z,y:elevation(x,z),height,width,seed,street:!!window.keeneStreetTree?.(x,z)},false);
  waterfront?.createTrees(plant,elevation,settings.water);
  const conifer=settings.conifers??['yosemite','crater'].includes(region);
  const firFraction=newEngland?clamp(settings.mixedFirFraction??(region==='moosehead'?.56:.30),0,1):(conifer?1:0);
  const treeSpacing=newEngland?clamp((settings.treeSpacing??18)*.68,10,20):(settings.treeSpacing??(region==='milford'?16:region==='lofoten'?24:21));
  const crownBounds=survey.crownBounds??[focusX-1445,focusZ-1445,focusX+1445,focusZ+1445];
  // A local wharf repair must not change the random draw order for the rest of
  // Maine's infill forest. Test its pre-existing regional elevation, then move
  // eligible local roots to the measured ground after their draw is complete.
  // Generated infill is most of a range's trees (about a million at Winnipesaukee);
  // each one is a JS record plus instance data, which a phone tab cannot hold.
  const phoneInfill=matchMedia('(pointer: coarse)').matches?.5:0,phoneInfillWidth=phoneInfill?Math.sqrt(1/phoneInfill)*.9:1;
  const infillHeight=repairedLanding?(x,z)=>repairedLanding.edge(x,z)>0?regionalElevation(x,z,true):elevation(x,z):elevation;
  for(let z=-h;z<h && (region!=='yosemite'||!crownPoints);z+=treeSpacing)for(let x=-h;x<h;x+=treeSpacing){
    const px=x+rand()*treeSpacing,pz=z+rand()*treeSpacing,y=infillHeight(px,pz);
    if(localDEM&&insideBrook(px,pz))continue;
    if(crownPoints&&px>crownBounds[0]&&pz>crownBounds[1]&&px<crownBounds[2]&&pz<crownBounds[3])continue;
    if(cityTrees&&Math.max(Math.abs(px-cityX),Math.abs(pz-cityZ))<600)continue;
    if(y>settings.top||wetGround(px,pz,y,newEngland?.8:4))continue;
    const biomass=growth(px,pz)*settings.cover;
    if(rand()>biomass)continue;
    const slope=Math.hypot(infillHeight(px+8,pz)-y,infillHeight(px,pz+8)-y)/8;
    if(slope>(region==='milford'?1.9:1.3))continue;
    const count=1+Math.floor(biomass*2.7*rand());
    for(let k=0;k<count;k++){
      const tx=px+(k?(rand()-.5)*treeSpacing:0),tz=pz+(k?(rand()-.5)*treeSpacing:0),ty=k?infillHeight(tx,tz):y;
      if(wetGround(tx,tz,ty,.8))continue;
      const height=settings.treeH*(.48+.66*rand());
      // Species mix varies gently by stand. Fir crowns rise as narrow spires;
      // a hardwood of the same height carries a broader, rounder canopy.
      const isFir=newEngland?rand()<clamp(firFraction+.10*Math.sin(tx*.006+tz*.0017)*Math.cos(tz*.004),0,1):conifer;
      const width=height*(isFir?.30+.19*rand():newEngland?.77+.32*rand():.68+.44*rand());
      const tree={x:tx,y:ty,z:tz,height,width,seed:rand()};
      // Phones keep half of the generated infill (surveyed crowns are untouched).
      // The choice hashes the position, so the random draw order and the layout
      // of every kept tree match the desktop forest; kept crowns widen to hold cover.
      if(phoneInfill){
        if(((Math.imul(Math.floor(tx*7.31)^Math.imul(Math.floor(tz*3.17),0x9E3779B1),0x85EBCA6B)>>>0)/4294967296)>=phoneInfill)continue;
        // Drawn wider to hold canopy cover; the crown's collision width stays the desktop one.
        tree.crownScale=phoneInfillWidth;
      }
      if(repairedLanding?.edge(tx,tz)>0){
        tree.y=elevation(tx,tz);if(wetGround(tx,tz,tree.y,.8))continue;
      }
      plant(tree,isFir);
    }
  }
  if(coastGeodata){
    coastGeodata.stats.stockTrees=trees.length;
    for(const [x,z,height,width,seed] of coastGeodata.candidates){
      const y=elevation(x,z);
      if(!Number.isFinite(y)||wetGround(x,z,y,1.7)||y>settings.top||blockVegetationAt(x,z,y))continue;
      if(acadia&&(islandAt(x,z)||window.acadiaSandOpening(x,z)||window.thunderHoleBareLedge(x,z)))continue;
      if(region==='lofoten'&&(harborTerrain?.edge(x,z)>.15||reineWall?.edge(x,z)>.15||reineTerrain?.edge(x,z)>.15||reineVillage?.blocks(x,z)||!birchCover||birchCover(x,z)!==1))continue;
      if(Math.hypot(elevation(x+3,z)-elevation(x-3,z),elevation(x,z+3)-elevation(x,z-3))/6>.82)continue;
      let close=false;
      for(let i=-1;i<=1;i++)for(let j=-1;j<=1;j++)for(const q of cells.get(cell(x+i*50,z+j*50))??[]){
        if(Math.hypot(q.x-x,q.z-z)<Math.max(5.7,q.width*.68)){close=true;break;}
      }
      if(close)continue;
      if(plant({x,y,z,height,width,seed,geodataCanopy:true,photoTint:coastGeodata.tint(x,z)},acadia&&seed<.48))coastGeodata.stats.accepted++;
    }
  }
  const canopyGeodata=scene.userData.geodata?.canopy;
  if(canopyGeodata){
    canopyGeodata.stats.stockTrees=trees.length;
    canopyGeodata.apply(elevation,(x,z,y)=>{
      if(!Number.isFinite(y)||wetGround(x,z,y,1.9)||inLake(x,z)||blockVegetationAt(x,z,y)||
         bankHabitat?.managedGround?.(x,z)||bankHabitat?.ownsTree(x,z)||repairedLanding?.edge(x,z)>.04)return false;
      if(Math.hypot(elevation(x+3,z)-elevation(x-3,z),elevation(x,z+3)-elevation(x,z-3))/6>.91)return false;
      for(let i=-1;i<=1;i++)for(let j=-1;j<=1;j++)for(const t of cells.get(cell(x+i*50,z+j*50))??[]){
        if(Math.hypot(t.x-x,t.z-z)<Math.max(6,t.width*.71))return false;
      }
      return true;
    },tree=>{
      tree.photoTint=spectral?.sample(tree.x,tree.z)?.tint;
      return plant(tree,true);
    });
  }
  // Fallen blocks come first: young growth keeps off the fresh tongues.
  const talus=kineo?window.addKineoTalus(THREE,scene,{elevation,water:settings.water+.16,sun,haze:color,grain:terrain.uniforms.localRhyolite.value}):null;
  // Young growth, standing dead and drift logs between the surveyed crowns.
  let woods=null;
  if(region==='moosehead'){
    const kindAt=window.aerieLandClassSampler(region);
    woods=window.mooseheadWoods({trees,bounds:crownBounds,elevation,water:settings.water+.16,
      shore:[survey.shore,...(survey.shoreHoles||[])],thin:matchMedia('(pointer: coarse)').matches?.45:1,
      blocked:(x,z,y)=>{
        const kind=kindAt(x,z);
        return kind===4||kind===5||kind===8||inLake(x,z)||blockVegetationAt(x,z,y)||!!talus?.covers(x,z)||
          !!bankHabitat?.managedGround?.(x,z)||!!bankHabitat?.ownsTree(x,z)||repairedLanding?.edge(x,z)>.04||
          [[6,0],[-6,0],[0,6],[0,-6]].some(([a,b])=>Number.isFinite(roofHeight?.(x+a,z+b)));
      }});
  }
  const updateDeadwood=woods?window.addMooseheadDeadwood(THREE,scene,{snags:woods.snags,logs:woods.logs,sun,haze:color,clock}):null;
  const sunMask=terrainLight;
  const updateWeather=region==='labrador'?window.addBerteWeather(THREE,scene,{sun,clock,sky,terrain,settings,survey}):
    region==='crater'?window.addCraterWeather(THREE,scene,{sun,clock,sky,terrain,water}):
    surry?window.addKeeneWeather(THREE,scene,{sun,clock,sky,terrain}):null;
  window.shadeAtlasForest(THREE,terrain,woods?trees.concat(woods.young):trees,sun,h);
  if(meadowField)terrain.fragmentShader=terrain.fragmentShader.replace('0. /* meadow tree shade */','texture2D(crownShadowField,xz/11000.+.5).r');
  // Main Street's trees stay in the collision grid but are drawn by the town.
  const pictured=surry?broadTrees.filter(t=>!t.street):woods?broadTrees.concat(woods.young.filter(t=>!t.conifer)):broadTrees;
  const updateHardwoods=pictured.length?window.addHardwoods(THREE,scene,pictured,{region,sun,sunMask,half:h,fogColor:color,clock}):null;
  const streetTrees=surry?broadTrees.filter(t=>t.street):[];
  if(streetTrees.length)window.addKeeneStreetTrees(THREE,scene,streetTrees,{sun,clock});
  function inLoop(x,z,pts){
    if(!pts?.length)return true;
    let inside=false;
    for(let i=0,j=pts.length-1;i<pts.length;j=i++){
      const a=pts[i],b=pts[j];
      if((a[1]>z)!==(b[1]>z)&&x<(b[0]-a[0])*(z-a[1])/(b[1]-a[1])+a[0])inside=!inside;
    }
    return inside;
  }
  function height(x,z){
    if(settings.water===undefined)return elevation(x,z);
    const ground=Math.max(elevation(x,z),cabert?.at(x,z)??-Infinity,reinevatnet?.at(x,z)??-Infinity,dam?.riverHeight(x,z,true)??-Infinity,shoreFloor?.(x,z)??-Infinity,cabin?.padHeight(x,z)??-Infinity);
    if(lightStations?.seaSurface&&ground<settings.water+1){
      return Math.max(ground,lightStations.seaSurface(x,z,clock.value));
    }
    return ground<settings.water+.16&&inLake(x,z)?settings.water+.16:ground;
  }
  const bankGrowth=region==='moosehead'?window.makeMooseheadBankGrowth(THREE,scene,{survey,
    ground:(x,z)=>Math.max(shoreFloor?.ground(x,z)??elevation(x,z),shoreFloor?.(x,z)??-Infinity),
    waterLevel:settings.water+.16,growth,roof:roofHeight,nearTrees:(x,z)=>cells.get(cell(x,z))||[],sun,sunMask,span:2*h,texture,clock}):null;
  // A shrub may grow under an existing crown. Keep the terrain and
  // building survey available separately from the full flight envelope.
  let schistTop=null;
  function structureHeightAt(x,z,altitude){
    return Math.max(height(x,z),schistTop?.(x,z)??-Infinity,hut?.clearance(x,z)??-Infinity,lucknow?.clearance(x,z)??-Infinity,footbridge?.bridgeAt(x,z,altitude)??-Infinity,footbridge?.rockTop(x,z)??-Infinity,bankGrowth?.clearance(x,z)??-Infinity,resort?.clearance(x,z,altitude)??-Infinity,cabin?.clearance(x,z)??-Infinity,campPlane?.clearance(x,z,altitude)??-Infinity,roofHeight?.(x,z,altitude)??-Infinity,dam?.structureHeight(x,z)??-Infinity,waterfrontHeight?.(x,z)??-Infinity);
  }
  function clearance(x,z,altitude){
    let y=structureHeightAt(x,z,altitude);
    const ix=Math.floor(x/50),iz=Math.floor(z/50);
    for(let dz=-1;dz<=1;dz++)for(let dx=-1;dx<=1;dx++){
      const id=(ix+dx+500)*cellStride+iz+dz+500,group=cells.get(id);
      if(group)for(const t of group){
        // Main Street's open crowns keep their drawn shape, not a woodland dome.
        if(t.streetCrown){y=Math.max(y,t.streetCrown.top(x,z));continue;}
        const d=Math.hypot(x-t.x,z-t.z)/(t.width*.5);if(d<1)y=Math.max(y,t.y+t.height*(1-d*d*.68));
      }
    }
    return y;
  }
  const start=([x,z,tx,tz,agl,glance=0,lookDown=0])=>({x,z,y:clearance(x,z)+agl,yaw:Math.atan2(x-tx,z-tz),glance,lookDown});
  const spawn=start(settings.launch),low=start(settings.low);
  const launches={lake:spawn,ridge:low};
  if(region==='moosehead'){
    launches.reeds={x:-1108,y:316.1,z:-2298,yaw:-1.560,glance:-25,lookDown:9};
    // Fly west alongside a surveyed balsam fir with the shoulder camera clear of its trunk.
    launches.kineo={x:1115,y:397,z:-1045,yaw:1.57,glance:0,lookDown:0};
    launches.canopy={x:1855.753,y:334.262,z:4123.347,yaw:Math.PI/2,glance:0,lookDown:0};
  }
  for(const [key,tuple] of Object.entries(waterfront?.launches||settings.extraLaunches||{}))launches[key]=start(tuple);
  let landmarks=waterfront?[...survey.landmarks.filter(mark=>!waterfront.landmarks.some(local=>local.name===mark.name)),...waterfront.landmarks]:survey.landmarks;
  if(region==='winnipesaukee'&&window.lucknowLandmark)landmarks=[...landmarks,window.lucknowLandmark];
  if(region==='winnipesaukee'&&window.winniTownDocks){
    landmarks=[...landmarks,...Object.values(window.winniTownDocks).map(s=>({
      name:s.name,x:s.landmark[0],z:s.landmark[1],approach:s.approach
    }))];
  }
  if(craterStructures)landmarks=landmarks.map(mark=>{
    if(mark.name==='Watchman Peak')return {...mark,x:-3942.83,z:379.27,approach:[-3992,377,-3936,386,30,0,9]};
    if(mark.name==='Cleetwood Cove')return {...mark,x:2877,z:-3420,approach:[2912,-3448,2835,-3338,16,13,10]};
    return mark;
  });
  if(dixville)landmarks=landmarks.map(mark=>mark.name==='The Balsams Grand Resort Hotel'?{...mark,approach:[-122,-202,-256,-340,38,0,7]}:mark);
  if(dixville)landmarks=[...landmarks,{name:'Mount Gloriette',x:-1150,z:1512,approach:[-540,930,-1150,1512,164,0,4]}];
  if(acadia){
    // Glide downhill beside the viewing steps. The chasm and its foam are
    // in front of the starboard shoulder, with clear Atlantic water beyond.
    landmarks=landmarks.map(p=>p.name==='Thunder Hole'?{...p,approach:[32,-57,71,-25,6,0,16]}:p);
    if(lightStations)landmarks.push(
      {name:'Egg Rock Light',x:4038.7,z:-3787.1,approach:[3940,-3739,4042,-3795,28,1,7]},
      {name:'Baker Island Light',x:-693.13,z:8792.34,approach:[-784,8714,-678,8802,22,0,7]},
      {name:"Baker Island Dance Floor",x:-478,z:9215,approach:[-411,9174,-506,9219,10,-1,7]}
    );
  }
  if(region==='lofoten'){
    landmarks=landmarks.map(mark=>mark.name==='Hamnøy'?{...mark,approach:[3746,3196,3867,2894,32,0,7]}:mark);
    landmarks=landmarks.map(mark=>mark.name==='Reine'?{...mark,x:1968,z:4335,approach:[2048,4301,1968,4335,24,0,9]}:mark);
    landmarks.push({name:'Reinebringen',x:1250,z:4964,approach:[1438,4954,1780,4320,38,0,14]});
    landmarks.push({name:'Reine fishing quay',x:1503,z:4427,approach:[1602,4506,1498,4409,15,1,7]});
    landmarks.push({name:'Reinevatnet',x:925,z:4336,approach:[1130,4435,806,4248,44,0,6]});
    landmarks.push({name:'Reine stockfish racks',x:2168,z:4360,approach:[2295,4334,2168,4360,24,0,10]});
    landmarks.push({name:'Olstinden',x:1570,z:1780,approach:[2570,2250,1570,1780,370,0,2]});
  }
  if(castleArea||pumiceMode==='control'){
    landmarks.push(
      {name:'Pumice Castle · Face Pass',x:5444,z:1827,approach:[5344,1900,5430,1765,22,-12,19]},
      {name:'Pumice Castle · Rim Glide',x:5444,z:1827,approach:[5432,1893,5453,1740,28,-18,26]}
    );
  }
  if(roofHeight?.colony)landmarks=[...landmarks,roofHeight.colony.landmark];
  if(brook)landmarks=[...landmarks,{name:brook.name}];
  if(ship)landmarks=landmarks.map(mark=>mark.name===ship.mark.name?ship.mark:mark);
  if(footbridge)landmarks=[...landmarks,footbridge.landmark];
  if(waterfallViews.size)landmarks=landmarks.map(mark=>{
    const falls=waterfallViews.get(mark.name);return falls?{...mark,x:falls.x,z:falls.z,falls,discoveryRadius:285}:mark;
  });
  if(cabin){
    const {cabin:porch,rainbow}=settings.extraLaunches;
    landmarks=landmarks.map(mark=>mark.x===survey.cabin.x&&mark.z===survey.cabin.z?{...mark,approach:porch}:mark);
    landmarks.push(campPlane.landmark);
    if(cabert)landmarks.push({name:'Lac Cabert outlet',x:-3509,z:1456,approach:[-3468,1481,-3560,1423,34,-1,15]},
      {name:'Lac Cabert headwater',x:-3917,z:1175,approach:[-3780,1320,-3917,1175,32,-2,12]});
    landmarks.push({name:'Rainbow overlook',x:rainbow[0],z:rainbow[1],approach:rainbow});
  }
  function blockVegetationAt(x,z,y=elevation(x,z)){
    if(hut?.contains(x,z)||window.parkBuildingAt?.(region,x,z))return true;
    if(lucknow?.noTree(x,z))return true;
    if(mountMajorTile&&mountMajorFocus.summit.bare(x,z))return true;
    if(footbridge?.ownsFlow(x,z)&&(footbridge.rockTop(x,z)>=y-.035||Number.isFinite(footbridge.waterAt(x,z))||Number.isFinite(footbridge.bridgeAt(x,z))))return true;
    if(craterStructures?.managed(x,z))return true;
    if(reineVillage?.blocks(x,z))return true;
    if(bankHabitat?.managedGround?.(x,z)||waterfront&&window.makeWinnipesaukeeWaterfront.openCampLanding(x,z))return true;
    return !!((acadia&&window.thunderHoleBareLedge(x,z))||resort?.inClearing(x,z)||cabin?.inClearing(x,z)||wetGround(x,z,y,.45)||dam?.onDam(x,z)||
      Number.isFinite(roofHeight?.(x,z))||Number.isFinite(waterfrontHeight?.(x,z)));
  }
  function groundCover(x,z){
    const y=elevation(x,z);
    return y>settings.top+110||blockVegetationAt(x,z,y)?-1:growth(x,z);
  }
  const world={region,treeGrid:{cells,size:50,cell},waterfalls,height,elevation,clearance,structureHeightAt,spawn,launches,landmarks,groundCover,blockVegetationAt,coverHalf:h,cityTerrainMaterial:surry?terrain:null,
    bounds:{minX:-(settings.flightHalf||h)+90,maxX:(settings.flightHalf||h)-90+(region==='crater'?520:0),minZ:region==='acadia'?-8550:-(settings.flightHalf||h)+90,maxZ:lightStations?9780:reineWall?5500:(settings.flightHalf||h)-90},waterLevel:settings.water,lakeLevel:settings.water,
    skyTexture:skyMap,cloudDensityMap:!acadia&&twilight&&twilight.sky+'-cloud.webp',sunDirection:sun,sunMask,trees,firTrees,forestLightSpan:2*h,longForest:newEngland||region==='yosemite'||region==='labrador',useFirForest:firTrees.length>0,altitudeOffset:0,
    update(dt,t,player){clock.value=t;berteRocks?.update(player);updateDeadwood?.(player);world.kineoTalus?.(player);campPlane?.update(t,player);lightStations?.update(t,player);if(world.islandMeshes)for(const mesh of world.islandMeshes)mesh.userData.updateDetail?.(player);reineVessel?.update();bankHabitat?.updateBoats?.(t,player,world.windField);updateDistantTerrain(player);updateTable(player);shoreDetail?.update(player);bankGrowth?.update(player);updateUplandWoods?.(player);updateWeather?.(t,player,world.windField);rainTrace?.(t,player,world.windField);updateHardwoods?.(player);if(water)water.material.uniforms.time.value=t*.65;}};
  if(worldOtterMetadata)world.otterTerrain=worldOtterMetadata;
  if(lightStations){world.acadiaLights=lightStations;world.islandMeshes=offshore.map(area=>area.add(THREE,scene,terrain,(x,z)=>regionalElevation(x,z,false),texture));}
  if(!survey.shore?.length&&shoreDetail)world.fieldBankAt=shoreDetail.closestBank;
  if(dam){world.riverSurfaceAt=dam.riverHeight;world.surryArmorPerch=dam.armorPerch;}
  if(dam?.park&&waterfalls)waterfalls.impacts.push(dam.park.impact);
  if(reinevatnet){world.channelWater=reinevatnet.at;world.reinevatnet=reinevatnet;}
  if(reineTerrain){world.reineVillage=reineVillage;world.reineVessel=reineVessel;world.blocksInfillTree=(x,z)=>reineTerrain.edge(x,z)>.2||reineWall?.edge(x,z)>.2;}
  if(craterStructures){world.craterRim=craterStructures;world.hydrography=survey;world.blocksInfillTree=(x,z)=>{const area=craterAreaAt(x,z);return window.rimVillagePaving?.(x,z)||area!==castleArea&&area?.edge(x,z)>.40;};}
  const openRoad=craterStructures?.blocksLooseClutter||reineVillage?.blocks||resort?.openRoadAt||bankHabitat?.managedGround||dam?.park?.managedGround;
  if(openRoad)world.openRoadAt=openRoad;
  if(resort){world.roadReliefWeight=resort.roadReliefWeight;world.estateDriveAt=resort.estateDriveAt;}
  if(waterfront||bankHabitat||resort||cityPark)world.blocksInfillTree=(x,z)=>
    lucknow?.noTree(x,z)||bankHabitat?.ownsTree(x,z)||waterfront?.blocksInfillTree(x,z)||cityPark?.ownsCanopy(x,z)||world.openRoadAt?.(x,z);
  world.geologyGround=shoreFloor?(x,z)=>Math.max(shoreFloor.ground(x,z),shoreFloor(x,z)):null;
  const updateUplandWoods=uplands?.woods(THREE,scene,world,clock,localDEM,bankSurveys,bankHabitat);
  if(bankGrowth)world.shoreThickets=bankGrowth;
  for(const bank of bankSurveys)bank.add(THREE,scene,terrain,(x,z)=>regionalElevation(x,z,false),texture);
  const addLocalLandform=()=>landmarkTerrain.add(THREE,scene,terrain,(x,z)=>regionalElevation(x,z,false),texture);
  if(landmarkTerrain&&region!=='labrador')world.landformMesh=addLocalLandform();
  if(yosemiteFallsTerrain){
    const exterior=(x,z)=>fallsBoundary.corrected(x,z,regionalElevation(x,z,false),regionalElevation);
    fallsBoundary.fit(yosemiteFallsTerrain.add(THREE,scene,terrain,exterior,texture));
  }
  if(easternSummits)world.easternSummits=easternSummits.add(THREE,scene,terrain,(x,z)=>regionalElevation(x,z,false),texture);
  for(const area of craterAreas){
    const underlying=area.spec.asset==='watchman'?(x,z)=>landmarkTerrain.height(x,z,regionalElevation(x,z,false)):(x,z)=>regionalElevation(x,z,false);
    const seam=area===castleArea?castleBoundary.finish(underlying):null;
    const carrier=seam?.height??underlying;
    const meshes=area.add(THREE,scene,terrain,carrier,texture);
    if(area===castleArea){
      castleSurface=area.surfacePatch(5440,1835,190,carrier);
      world.pumiceCastle={meshes,material:meshes.children[0].material,surface:castleSurface,seam,area};
    }
  }
  waterfront?.finishIslandTerrain(world.landformMesh);
  if(reineWall)world.reineWall=reineWall.add(THREE,scene,terrain,(x,z)=>regionalElevation(x,z,false),texture);
  for(const coastalSurvey of [harborTerrain,easternSkerries,reineTerrain]){
    if(!coastalSurvey)continue;
    const harbor=coastalSurvey.add(THREE,scene,terrain,(x,z)=>regionalElevation(x,z,false),texture);
    if(coastalSurvey===harborTerrain){
      window.fitHamnoyTidalWater(THREE,water,harbor);
      // The lidar resolves the landing rock on the outer shore. Use its
      // actual top for talon contact as the eagle follows the tide line.
      world.surveyedPerchShelf={label:'Hamnøy tidal ledge',
        height:harborTerrain.surfacePatch(3867,3146,117,(x,z)=>regionalElevation(x,z,false))};
    }
    harbor.traverse(mesh=>{if(mesh.isMesh)shoreDetail.terrainEdges(mesh.geometry,false);});
  }
  if(woods)world.youngFirs=woods.young.filter(t=>t.conifer);
  if(kineo){world.kineoTerrainMaterial=terrain;world.kineoBase=(x,z)=>regionalElevation(x,z,false);
    world.kineoTalus=talus;}
  if(footbridge){world.surveyedCreek=footbridge;world.blocksInfillTree=footbridge.contains;world.ownsFallsWater=(x,z)=>window.yosemiteFallsWater(x,z)||footbridge.ownsFlow(x,z);world.talusFans=survey.talusFans;world.elCapitanMeadowCover=meadowField.cover;}
  const rainTrace=window.makeRainTrace(THREE,scene,{world,terrain,water,cabin,survey,inLake,ground:(x,z)=>Math.max(shoreFloor?.ground(x,z)??elevation(x,z),shoreFloor?.(x,z)??-Infinity)});
  if(landmarkTerrain&&region==='labrador'){
    // The camp's finite rain volume must be in the shader before the ortho
    // inset clones it, otherwise its rectangular edge cuts through the woods.
    world.landformMesh=addLocalLandform();
    world.berteCanopyAir=window.berteCanopyAir(terrain.uniforms);
    if(cabert){
      cabertTerrain.add(THREE,scene,terrain,(x,z)=>regionalElevation(x,z,false),texture);
      world.cabertOutlet=window.addCabertOutlet(THREE,scene,cabert,texture,skyMap,sun,clock,elevation);
      world.cabertOutlet.profile=cabert;world.blocksInfillTree=(x,z)=>cabert.ownsCrowns(x,z)||Number.isFinite(cabert.at(x,z));
    }
  }

  if(localDEM){
    // Reuse the lit regional rock and forest shader. Only the local photograph's
    // coordinates change, so even the busiest waterfront stays in its texture budget.
    const material=terrain.clone(),{x,z,half}=localDEM;
    material.uniforms={...terrain.uniforms,aerial:{value:texture(region==='crater'?'crater-plaikni-banks.webp':'falls-'+region+'-ortho.webp')}};
    material.fragmentShader=terrain.fragmentShader.replace(/vec3 photo=mix\(texture2D\(aerial,photoUv\).*?;/,
      'vec3 photo=texture2D(aerial,(vec2(xz.x,-xz.y)-vec2('+x+'.0,'+(-z)+'.0))/'+(half*2)+'.0+.5).rgb;');
    window.shadeRegionalBrook(THREE,material,brookMeshes,brook);
    if(streamWoodland){
      // Kineo's core-only detail sampler has no coverage at Cold Stream.
      // Share its texture unit with the local stand image on these four tiles.
      material.uniforms.detailOrtho={value:streamWoodland};
      uplands.shadeColdStream(material,localDEM,true);
    }
    for(const mesh of brookMeshes){mesh.material=material;mesh.userData.prepareFlightMaterial=true;mesh.name=brook.name+' · surveyed stream bed';}
    if(region==='crater'){
      window.shadePlaikniBanks(material);
      window.addPlaikniMeadow(THREE,scene,elevation);
    }
  }
  if(mountMajorTile){
    scene.add(mountMajorFocus.finish(terrain,mountMajorTile));
    world.mountMajorFocus={state:'ready',startup:true,veneer:mountMajorFocus.summit.veneer};
  }else if(mountMajorFocus){
    mountMajorFocus.dispose();
    delete scene.userData.mountMajorFocus;
  }
  if(tableHeight)buildTable();
  if(dixville)schistTop=window.addDixvilleSchist(THREE,scene,{elevation,material:terrain,table:tableMaterial,
    blocked:(x,z)=>resort.openRoadAt(x,z,6)});
  if(region==='labrador')window.lightBerteNarrows(THREE,scene,world.berteCanopyAir);
  if(hut||lucknow)world.blocksLooseStone=(x,z)=>hut?.contains(x,z)||lucknow?.openLawn(x,z);
  return world;
};

// Keep the flight's original even–odd rule. Water birds, the eagle and the
// shoreline can ask about the same large lake hundreds of times per frame.
window.makeAtlasWorld.indexLakeOutline=function indexLakeOutline(shore,holes){
  const bandSize=96;
  function indexRing(points){
    if(!points?.length)return null;
    const bands=new Map();
    let minX=Infinity,maxX=-Infinity,minZ=Infinity,maxZ=-Infinity;
    for(let i=0,j=points.length-1;i<points.length;j=i++){
      const a=points[i],b=points[j];
      minX=Math.min(minX,a[0]);maxX=Math.max(maxX,a[0]);
      minZ=Math.min(minZ,a[1]);maxZ=Math.max(maxZ,a[1]);
      if(a[1]===b[1])continue;
      const first=Math.floor(Math.min(a[1],b[1])/bandSize);
      const last=Math.floor(Math.max(a[1],b[1])/bandSize);
      const edge=[a[0],a[1],b[1],b[0]-a[0],b[1]-a[1]];
      for(let k=first;k<=last;k++){
        let row=bands.get(k);
        if(!row)bands.set(k,row=[]);
        row.push(edge);
      }
    }
    return {bands,minX,maxX,minZ,maxZ};
  }
  function contains(ring,x,z,key){
    if(!ring)return true;
    if(x<ring.minX||x>ring.maxX||z<ring.minZ||z>ring.maxZ)return false;
    const row=ring.bands.get(key);
    if(!row)return false;
    let odd=false;
    for(const edge of row){
      // Preserve the old comparison and division order, including vertices
      // shared by two segments, horizontal shores and island outline points.
      if((edge[1]>z)!==(edge[2]>z)&&x<edge[3]*(z-edge[1])/edge[4]+edge[0])odd=!odd;
    }
    return odd;
  }
  const outer=indexRing(shore),islands=new Map();
  for(const points of holes||[]){
    const island=indexRing(points);
    if(!island)return ()=>false;
    for(let k=Math.floor(island.minZ/bandSize);k<=Math.floor(island.maxZ/bandSize);k++){
      let row=islands.get(k);
      if(!row)islands.set(k,row=[]);
      row.push(island);
    }
  }
  return (x,z)=>{
    const key=Math.floor(z/bandSize);
    if(!contains(outer,x,z,key))return false;
    const row=islands.get(key);
    if(row)for(const island of row)if(contains(island,x,z,key))return false;
    return true;
  };
};
