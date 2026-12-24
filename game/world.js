/* Water surface derived from three.js Water, MIT licensed. */
window.makeWorld = function makeWorld(THREE, scene) {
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
		mirrorCamera.userData.lakeReflection = true;

		const renderTarget = new WebGLRenderTarget( textureWidth, textureHeight );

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

				vec4 getNoise( vec2 uv ) {
					vec2 uv0 = ( uv / 103.0 ) + vec2(time / 17.0, time / 29.0);
					vec2 uv1 = uv / 107.0-vec2( time / -19.0, time / 31.0 );
					vec2 uv2 = uv / vec2( 8907.0, 9803.0 ) + vec2( time / 101.0, time / 97.0 );
					vec2 uv3 = uv / vec2( 1091.0, 1027.0 ) - vec2( time / 109.0, time / -113.0 );
					vec4 noise = texture2D( normalSampler, uv0 ) +
						texture2D( normalSampler, uv1 ) +
						texture2D( normalSampler, uv2 ) +
						texture2D( normalSampler, uv3 );
					return noise * 0.5 - 1.0;
				}

				void sunLight( const vec3 surfaceNormal, const vec3 eyeDirection, float shiny, float spec, float diffuse, inout vec3 diffuseColor, inout vec3 specularColor ) {
					vec3 reflection = normalize( reflect( -sunDirection, surfaceNormal ) );
					float direction = max( 0.0, dot( eyeDirection, reflection ) );
					specularColor += pow( direction, shiny ) * sunColor * spec;
					diffuseColor += max( dot( sunDirection, surfaceNormal ), 0.0 ) * sunColor * diffuse;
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
					// Directional wind waves carry the large reflected shapes. Capillary
          // waves resolve only while their wavelength spans a screen pixel.
          vec2 surface=worldPosition.xz;
          vec2 footprint=fwidth(surface);
          float pixel=max(footprint.x,footprint.y);
          vec4 noise=getNoise(surface*size);
          vec2 swell=texture2D(normalSampler,surface*.0051+vec2(.002,-.004)*time).rg-.5;
          vec2 chop=texture2D(normalSampler,surface*vec2(.046,.070)-vec2(.018,.009)*time).rg-.5;
          vec2 capillary=texture2D(normalSampler,surface*.245+vec2(.041,-.031)*time).rg-.5;
          float wind=.72+.37*noise.r+.26*sin(surface.y*.0027+surface.x*.006);
          vec2 train=vec2(.55,-.835);
          float broad=dot(surface,train);
          swell+=train*(.23*sin(broad*.076-time*1.07+13.*swell.x)+.12*sin(broad*.144-time*1.36));
          vec2 slope=(swell*.24+chop*.44*(1.-smoothstep(.55,7.,pixel))
                       +capillary*.20*(1.-smoothstep(.12,1.2,pixel)))*wind;
          vec3 surfaceNormal=normalize(vec3(slope.x,1.,slope.y));
          vec3 worldToEye=eye-worldPosition.xyz;
          vec3 eyeDirection=normalize(worldToEye);
          float distance=length(worldToEye);
          vec2 projection=mirrorCoord.xy/mirrorCoord.w;
          vec2 warp=surfaceNormal.xz*distortionScale*(.11+.64/max(5.,distance));
          vec2 uvReflection=clamp(projection+warp,vec2(.002),vec2(.998));
          vec2 blur=vec2(.0009,.0017)*(1.+.45*wind);
          vec3 reflectionSample=.5*texture2D(mirrorSampler,uvReflection).rgb
            +.25*texture2D(mirrorSampler,clamp(uvReflection+blur,0.,1.)).rgb
            +.25*texture2D(mirrorSampler,clamp(uvReflection-blur,0.,1.)).rgb;
          float theta=clamp(dot(eyeDirection,surfaceNormal),0.,1.);
          float cosTransmission=sqrt(1.-.5625*(1.-theta*theta));
          float rs=(theta-1.333*cosTransmission)/(theta+1.333*cosTransmission);
          float rp=(1.333*theta-cosTransmission)/(1.333*theta+cosTransmission);
          float reflectance=.5*(rs*rs+rp*rp);
          vec3 halfVector=normalize(eyeDirection+sunDirection);
          float cosHalf=max(dot(halfVector,surfaceNormal),.001);
          float rough=.057+.023*wind;
          float variance=rough*rough;
          float microfacets=variance/(3.14159*pow(max(.0001,1.+(variance-1.)*cosHalf*cosHalf),2.));
          float sunSpecular=.00095*microfacets/(.16+theta);
          float windPatch=smoothstep(.38,.96,wind);
          vec3 scattered=waterColor*(.64+.26*theta+.13*wind+.43*dot(slope,normalize(sunDirection.xz)));
          scattered+=vec3(.010,.018,.023)*windPatch;
          vec3 outgoingLight=mix(scattered,reflectionSample,reflectance)
            +sunColor*min(.94,sunSpecular)*getShadowMask();
          gl_FragColor = vec4( outgoingLight, alpha );

					#include <tonemapping_fragment>
					#include <colorspace_fragment>
					#include <fog_fragment>	
				}`

		};

		const material = new ShaderMaterial( {
			name: mirrorShader.name,
			extensions: { derivatives: true },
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

		scope.onBeforeRender = function ( renderer, scene, camera ) {

			if ( window.aerieSkipReflection?.( scope ) ) return;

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


  const survey = window.ALPINE_SURVEY;
  const decode = data => new Int16Array(Uint8Array.from(atob(data), c => c.charCodeAt(0)).buffer);
  const heights = decode(survey.elevation);
  const region = decode(survey.region);
  const eastWall = window.eastHeadwall ? decode(window.eastHeadwall) : null;
  const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
  const smooth = (a,b,x) => { const f=clamp((x-a)/(b-a),0,1); return f*f*(3-2*f); };
  const loader = new THREE.TextureLoader();
  function texture(file, repeat = false) {
    const t = loader.load(file);
    t.anisotropy = 8;
    if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping;
    return t;
  }
  // Each mesh cell is split along its NE/SW diagonal. Collision samples the identical surface.
  function sample(buffer, count, half, x, z) {
    const scale = (count-1)/(2*half);
    const u = clamp((x+half)*scale,0,count-1), v = clamp((z+half)*scale,0,count-1);
    const i = Math.min(count-2, Math.floor(u)), j = Math.min(count-2, Math.floor(v));
    const a = u-i, b = v-j, n = j*count+i;
    if (a+b<=1) return (buffer[n] + a*(buffer[n+1]-buffer[n]) + b*(buffer[n+count]-buffer[n]))/8;
    const opposite = buffer[n+count+1];
    return (opposite+(1-a)*(buffer[n+count]-opposite)+(1-b)*(buffer[n+1]-opposite))/8;
  }
  const landmarkTerrain=window.aerieRegionalLandforms?.get('swiss');
  const strandSurvey=window.aerieRegionalLandforms?.get('swisswest');
  const forefield=window.aerieRegionalLandforms?.get('frunden');
  const lidar=scene.userData.geodata?.lidar;
  const groundMaterials=new Map([landmarkTerrain,strandSurvey,forefield].filter(Boolean).map(area=>[area,new Set()]));
  // The east delta's two surveys were flown at different lake stages. One smooth
  // shore joins them, where the wall survey otherwise began as a saw-toothed step.
  function joinDelta(x,z,y){
    const w=smooth(425,450,x)*(1-smooth(615,650,x))*smooth(540,570,z)*(1-smooth(760,790,z));
    if(w<=0)return y;
    const inland=z-(720-68*smooth(430,620,x)+5*Math.sin(x*.055)+2.5*Math.sin(x*.17)),open=(1-w)*14;
    return inland>0?Math.max(Math.min(y,.25*inland+.02+open),Math.min(1.6,.05*inland)-open)
                   :Math.max(Math.min(y,Math.max(-4,.06*inland)+open),.35*inland-open);
  }
  function elevation(x,z){return joinDelta(x,z,surveyElevation(x,z));}
  function surveyElevation(x,z){
    const base=nativeElevation(x,z);
    if(forefield?.edge(x,z))return forefield.height(x,z,base);
    if(strandSurvey?.edge(x,z))return strandSurvey.height(x,z,base);
    if(landmarkTerrain?.edge(x,z))return landmarkTerrain.height(x,z,base);
    const registered=scene.userData.flightGround?.height(x,z,base)??base;
    return lidar?.replace(x,z,registered)??registered;
  }
  const fitLandingBank=window.makeOeschinenLanding.fitBank();
  function nativeElevation(x,z){return fitLandingBank(x,z,coarseElevation(x,z));}
  function coarseElevation(x,z){
    const border = Math.max(Math.abs(x),Math.abs(z));
    const regional=()=>sample(region,513,16000,x,z)+window.rangeRelief("swiss",x,z);
    if (border>=4000) return regional();
    const local = sample(heights,1001,4000,x,z);
    if (eastWall && x>500 && x<1500 && z>0 && z<1000) {
      const y=sample(eastWall,501,500,x-1000,z-500);
      const edge=Math.min(x-500,1500-x,z,1000-z);
      const mix=smooth(0,32,edge);
      return local*(1-mix)+(local<0 && y<1.25 ? Math.min(local,y) : y)*mix;
    }
    if (border<3900) return local;
    const blend = smooth(3900,4000,border);
    return local*(1-blend)+regional()*blend;
  }
  const shore = survey.shore.map(([x,z]) => ({x,z}));
  function insideLake(x,z) {
    if (x < -890 || x > 925 || z < -220 || z > 775) return false;
    let inside=false;
    for(let i=0,j=shore.length-1;i<shore.length;j=i++) {
      const a=shore[i], b=shore[j];
      if ((a.z>z)!==(b.z>z) && x < a.x+(b.x-a.x)*(z-a.z)/(b.z-a.z)) inside=!inside;
    }
    return inside;
  }
  const height = (x,z) => insideLake(x,z) ? Math.max(0,elevation(x,z)) : elevation(x,z);
  const sun = new THREE.Vector3(-.79,.245,.36).normalize();
  scene.fog = new THREE.FogExp2(0x9395a6,.000077);
  const hemisphere = new THREE.HemisphereLight(0xffe8db,0x737e72,1.72);
  const directional = new THREE.DirectionalLight(0xffc489,2.35);
  directional.position.copy(sun).multiplyScalar(3000);
  scene.add(hemisphere,directional);
  // Fair-weather cumulus for an alpine afternoon. The desert bend keeps the
  // sunset panorama this world used to share with it.
  const skyMap = texture('atlas-winnipesaukee-sky.webp');
  skyMap.wrapS = THREE.RepeatWrapping;
  // Panorama longitude wraps at the antimeridian. Regular bilinear sampling
  // avoids choosing a coarse mip on the single derivative-discontinuous column.
  skyMap.generateMipmaps = false;
  skyMap.minFilter = THREE.LinearFilter;
  const sky = new THREE.Mesh(new THREE.SphereGeometry(1,48,24),new THREE.ShaderMaterial({
    side:THREE.BackSide, depthWrite:false,
    uniforms:{panorama:{value:skyMap}, sun:{value:sun}},
    vertexShader:`varying vec3 ray;void main(){ray=position;vec4 p=projectionMatrix*vec4(mat3(viewMatrix)*position,1.);gl_Position=p.xyww;}`,
    fragmentShader:`uniform sampler2D panorama;uniform vec3 sun;varying vec3 ray;
      // The photographed glow sits at u=.189. Keep it on the light's bearing.
      void main(){vec3 d=normalize(ray);float u=(atan(d.z,d.x)-atan(sun.z,sun.x))*.159154943+.189;
        float v=asin(clamp(d.y,-1.,1.))*.318309886+.5;
        vec3 c=texture2D(panorama,vec2(u,clamp(v,.015,.998))).rgb;
        // Cover the ghost of a removed object on this horizon by joining the sky
        // on its two sides. A copy from one side left a straight edge.
        float ghost=(1.-smoothstep(.012,.022,abs(fract(u)-.133)))*(1.-smoothstep(.523,.548,v));
        vec3 beside=mix(texture2D(panorama,vec2(.110,clamp(v,.015,.998))).rgb,
          texture2D(panorama,vec2(.156,clamp(v,.015,.998))).rgb,smoothstep(.112,.154,fract(u)));
        c=mix(c,beside,ghost);
        float angle=distance(d,sun);
        c+=vec3(.20,.15,.085)*exp(-7.0*angle);
        c+=vec3(.75,.68,.52)*(1.-smoothstep(.004,.009,angle));
        gl_FragColor=vec4(c,1.);
      }`
  }));
  sky.frustumCulled=false;sky.renderOrder=-1000;scene.add(sky);
  const stone=texture('rock.jpg',true), stoneNormal=texture('granite-normal.jpg',true), earth=texture('alpine-tundra.webp',true);
  const visibility=texture('terrain-light.jpg');
  const karstLight=texture('swiss-karst-light.webp');
  const strata=texture('cliff-strata.jpg',true), strataNormal=texture('cliff-strata-normal.jpg',true), surveyNormals=texture('survey-normals.jpg');
  const alpineVertex = `varying vec3 wp,norm;varying vec2 tileUv;
    void main(){wp=position;norm=normal;tileUv=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`;
  const fieldGround=texture('field-ground-scans.webp');
  const wallPhotograph=texture(matchMedia('(pointer: coarse)').matches
    ? 'oeschinen-east-limestone-mobile.webp' : 'oeschinen-east-limestone.webp');
  const alpineFragment = `${window.aerieFieldShader('swiss')}
    uniform sampler2D wallPhotograph,groundScan;uniform sampler2D karstLight;uniform sampler2D photo,stone,normalMap,earth,sunMask,strata,strataNormal,surveyNormals;uniform vec3 sun;
    varying vec3 wp,norm;varying vec2 tileUv;

    // The survey photograph was flown under its own sun, and its shadows are
    // near-black blue-grey. The ground is lit here, so give the rock back.
    vec3 oeUnshade(vec3 c,float land){
      float grey=dot(c,vec3(.27,.60,.13));
      float oeCast=(1.-smoothstep(.25,.46,grey))*smoothstep(-.005,.065,c.b-c.r)
                 *(1.-smoothstep(-.012,.04,c.g-c.b))*land;
      vec3 oeOpen=mix(c,vec3(grey)*vec3(1.05,1.,.93),.82)*clamp(.53/(grey+.07),1.,2.5);
      return mix(c,oeOpen,oeCast*.9);
    }
    float oeHash(float p){p=fract(p*.1031);p*=p+33.33;p*=p+p;return fract(p);}
    // One bed of limestone. x is its tone, y the shadow below the lip of the
    // bed above less the light on its tread, both filtered over the pixel.
    vec2 oeBed(float t,float w){
      float i=floor(t),f=t-i,edge=clamp(w,.015,.45);
      float tone=mix(oeHash(i),oeHash(i+1.),smoothstep(1.-edge,1.,f));
      float lip=smoothstep(.79-edge,.79+edge,f)*(1.-smoothstep(1.-edge,1.,f));
      float tread=(1.-smoothstep(.13-edge,.13+edge,f))*smoothstep(0.,edge,f);
      float strength=smoothstep(.22,.78,oeHash(i+37.));
      float fine=1.-smoothstep(.22,.55,w);
      return vec2((tone-.5)*(1.-smoothstep(.4,.9,w)),mix(.04,lip*strength-.55*tread*strength,fine));
    }

    // Close rock, turf and scree are measured in metres and lit from their own
    // steps: two-metre survey texels only give smooth smears at this range.
    float oeqHash(vec3 p){p=fract(p*vec3(.1031,.1030,.0973));p+=dot(p,p.yxz+33.33);return fract((p.x+p.y)*p.z);}
    float oeqNoise(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);
      return mix(mix(oeqHash(vec3(i,3.)),oeqHash(vec3(i.x+1.,i.y,3.)),f.x),
                 mix(oeqHash(vec3(i.x,i.y+1.,3.)),oeqHash(vec3(i+1.,3.)),f.x),f.y);}
    // Every bed shifts its joints, so blocks never line up into a grid.
    vec3 oeqCell(vec3 p,vec3 size){
      float bed=floor(p.y/size.y),shift=oeqHash(vec3(bed,size.y,7.));
      return vec3(floor((p.x+shift*size.x*3.1)/size.x),bed,floor((p.z+shift*size.z*5.7)/size.z));}
    float oeqStand(vec3 p,vec3 size){return oeqHash(oeqCell(p,size));}
    // x: direct sun reaching the face, y: undercut, z: ledge top, w: open joint.
    vec4 oeqSteps(vec3 q,vec3 size,vec2 toSun,float e){
      float h=oeqStand(q,size);
      float above=max(oeqStand(q+vec3(0.,.13*size.y,0.),size)-h,0.);
      float higher=max(oeqStand(q+vec3(0.,.36*size.y,0.),size)-h-.28,0.);
      float side=max(oeqStand(q+vec3(toSun.x,0.,toSun.y)*size.x*.16,size)-h-.1,0.);
      float under=clamp(above*2.4+higher*1.5,0.,1.);
      float ledge=step(.14,h-oeqStand(q+vec3(0.,.10*size.y,0.),size));
      float joint=step(.001,abs(oeqStand(q+vec3(e,0.,e*.7),size)-h));
      return vec4(1.-clamp(under+side*2.4,0.,1.),under,ledge,joint);
    }

    vec3 oeqHash3(vec3 p){p=fract(p*vec3(.1031,.1030,.0973));p+=dot(p,p.yxz+33.33);return fract((p.xxy+p.yxx)*p.zyx);}
    // Irregular broken blocks. xyz are the block's own random numbers, w grows
    // from zero on the face it shares with its neighbour.
    vec4 oeqBreak(vec3 p){
      vec3 i=floor(p-.5),id=vec3(.5);float a=9.,b=9.;
      for(int k=0;k<8;k++){
        vec3 c=i+vec3(float(k-(k/2)*2),float(k/2-(k/4)*2),float(k/4));
        vec3 h=oeqHash3(c),r=c+.5+(h-.5)*.8-p;
        float d=dot(r,r);
        if(d<a){b=a;a=d;id=h;}else if(d<b)b=d;
      }
      return vec4(id,sqrt(b)-sqrt(a));
    }
    // x: which bed, y: metres above its floor, z: metres below its top. Beds are
    // from under three to nineteen metres thick.
    vec3 oeqBedAt(float v){
      float i=floor(v/11.);
      float lo=11.*(i+.75*(oeqHash(vec3(i,5.,1.))-.5)),hi=11.*(i+1.+.75*(oeqHash(vec3(i+1.,5.,1.))-.5));
      if(v<lo){hi=lo;i-=1.;lo=11.*(i+.75*(oeqHash(vec3(i,5.,1.))-.5));}
      else if(v>hi){lo=hi;i+=1.;hi=11.*(i+1.+.75*(oeqHash(vec3(i+1.,5.,1.))-.5));}
      return vec3(i,v-lo,hi-v);
    }

    // Sample a ninety-metre photographed turf and scree outcrop. The measured
    // displacement shifts protruding stones across the line of sight during a
    // low pass. Offset orientations suppress a visible square repeat.
    vec3 tundraColour(sampler2D scan,vec3 pos,vec3 geom,vec3 aerialColour,float range){
      vec3 view=normalize(cameraPosition-pos);
      vec2 parallax=view.xz/max(.23,abs(dot(view,geom)))*(.017*(1.-smoothstep(65.,360.,range)));
      vec2 u=vec2(pos.x,-pos.z)/87.;
      mat2 turn=mat2(.927,.375,-.375,.927);
      vec2 v=turn*u*.879+vec2(.371,.682);
      float blend=smoothstep(-.65,.66,sin(pos.x*.0107+pos.z*.0063)+.62*cos(pos.z*.0142));
      float first=texture2D(scan,u).a-.48;
      float second=texture2D(scan,v).a-.48;
      vec3 capture=mix(texture2D(scan,u+parallax*vec2(1.,-1.)*first).rgb,
                       texture2D(scan,v+turn*(parallax*vec2(1.,-1.))*second).rgb,blend);
      float Y=dot(capture,vec3(.26,.57,.17));
      float parent=dot(aerialColour,vec3(.26,.57,.17));
      vec3 tin=mix(aerialColour/(parent+.035),capture/(Y+.03),.28);
      return tin*clamp(.34+.58*parent,.34,.78)*clamp((Y+.03)/.295,.38,1.64);
    }
    vec3 aerial(vec3 color,float cameraDist) {
      vec3 view=normalize(wp-cameraPosition);
      float warmth=pow(max(dot(view,sun),0.),3.5);
      vec3 haze=mix(vec3(.43,.51,.62),vec3(.94,.73,.58),warmth);
      // Integrate an exponential aerosol layer along the view ray. The valley
      // floor holds more evening haze than the clear air above the cirques.
      float fromY=max(cameraPosition.y,0.)/470.;
      float toY=max(wp.y,0.)/470.;
      float delta=toY-fromY;
      float aerosol=abs(delta)<.01 ? exp(-.5*(fromY+toY)) :
        (exp(-fromY)-exp(-toY))/delta;
      float extinction=cameraDist*(.000034+.00016*aerosol)*(1.+.47*warmth);
      return mix(color,haze,1.-exp(-extinction*.71));
    }
    void main(){
      vec3 n=normalize(norm); float d=distance(wp,cameraPosition);
      float oeLand=smoothstep(1.,6.,wp.y);
      vec3 rgb=oeUnshade(texture2D(photo,tileUv).rgb,oeLand);
      vec3 oeqPhoto=rgb;
      float lum=dot(rgb,vec3(.27,.60,.13));
      float closeup=1.-smoothstep(180.,2450.,d);
      vec2 surveyUv=vec2(wp.x+2000.,2000.-wp.z)/4000.;
      float surveyWeight=1.-smoothstep(.475,.50,max(abs(surveyUv.x-.5),abs(surveyUv.y-.5)));
      vec3 geomNormal=normalize(texture2D(surveyNormals,clamp(surveyUv,0.,1.)).rgb*2.-1.);
      n=normalize(mix(n,geomNormal,surveyWeight*(.94-.2*smoothstep(600.,2600.,d))));
      float steep=1.-smoothstep(.36,.87,n.y);
      float vegetation=smoothstep(.008,.12,rgb.g-rgb.r*.99);
      // In summer, pale ground below the glacier tongues is limestone and scree, not snow.
      float snow=smoothstep(.62,.94,lum)*smoothstep(-.05,.015,min(rgb.b-rgb.r,rgb.g-rgb.r))*smoothstep(540.,760.,wp.y);
      float sheer=1.-smoothstep(.18,.54,min(n.y,normalize(norm).y));
      float rockMix=max(sheer,steep*(1.-.75*vegetation)*(1.-snow));
      // Survey photos have a vertical line of sight. Replace the directional stretch on near-vertical
      // faces using two photographic rock scans projected along the two side axes, in metres.
      float axis=abs(n.x)/(abs(n.x)+abs(n.z)+.0001);
      float bedding=wp.y+.21*wp.x+.11*wp.z+7.*sin(wp.x*.008+wp.z*.004)+2.*sin(wp.z*.024);
      vec2 uvX=vec2(wp.z,bedding), uvZ=vec2(-wp.x,bedding);
      vec3 jointA=mix(texture2D(strata,uvZ*vec2(.020,.028)).rgb,
                      texture2D(strata,uvX*vec2(.020,.028)).rgb,axis);
      vec3 jointB=mix(texture2D(strata,uvZ*vec2(.0064,.009)+vec2(.29,.78)).rgb,
                      texture2D(strata,uvX*vec2(.0064,.009)+vec2(.29,.78)).rgb,axis);
      vec3 grain=mix(texture2D(stone,uvZ*.079).rgb,texture2D(stone,uvX*.079).rgb,axis);
      vec3 normalFine=mix(texture2D(normalMap,uvZ*.079).rgb,texture2D(normalMap,uvX*.079).rgb,axis)*2.-1.;
      vec3 normalJoint=mix(texture2D(strataNormal,uvZ*vec2(.020,.028)).rgb,
                           texture2D(strataNormal,uvX*vec2(.020,.028)).rgb,axis)*2.-1.;
      // Facets tens of metres across keep a far buttress from reading as clay.
      vec3 normalMass=mix(texture2D(strataNormal,uvZ*vec2(.0047,.0061)+vec2(.61,.27)).rgb,
                          texture2D(strataNormal,uvX*vec2(.0047,.0061)+vec2(.61,.27)).rgb,axis)*2.-1.;
      vec3 mineralNormal=normalFine*.50+normalJoint*1.2+normalMass*1.25;
      vec3 broad=oeUnshade(texture2D(photo,tileUv,4.).rgb,oeLand);
      float macroLum=dot(broad,vec3(.28,.55,.17));
      vec3 joint=jointA*.73+jointB*.27;
      float fault=dot(joint,vec3(.28,.55,.17));
      float detail=dot(grain,vec3(.28,.55,.17));
      vec3 localStone=mix(vec3(fault),joint,.26)*mix(.47+1.09*macroLum,.69+.32*macroLum,sheer);
      localStone*=mix(.76+.57*detail,1.,smoothstep(600.,2500.,d));
      localStone*=clamp(vec3(.88)+.32*broad/(macroLum+.10),.78,1.22);
      float sharpFace=clamp(rockMix*1.13,0.,.94);
      vec3 foldedRock=localStone*clamp(.69+.74*fault,.63,1.24);
      rgb=mix(rgb,foldedRock,sharpFace*(1.-.37*smoothstep(520.,3600.,d)));
      // Beds of uneven thickness, upright water stains and pale fresh scars,
      // all fixed in metres. Applied after the light, so photographs keep them.
      float oeBare=smoothstep(.10,.55,rockMix)*(1.-snow)*(1.-.6*vegetation)*smoothstep(3.,14.,wp.y);
      float oeWarp=texture2D(stone,vec2(wp.x-wp.z,wp.x+wp.z)*.0019).g-.41;
      float oeFold=texture2D(stone,vec2(wp.x,wp.z)*.00062+.37).g-.41;
      float oeThick=(bedding+oeWarp*90.+oeFold*240.)/29.,oeThin=(bedding+oeWarp*55.+oeFold*240.)/8.3;
      vec2 oeA=oeBed(oeThick,fwidth(oeThick)),oeB=oeBed(oeThin,fwidth(oeThin));
      float oeRun=mix(texture2D(stone,vec2(-wp.x*.0153,wp.y*.0017)).g,
                      texture2D(stone,vec2(wp.z*.0153,wp.y*.0017)).g,axis);
      // Close to, the rock shows its own seeps; broad stripes read as hung cloth.
      float oeStain=smoothstep(.425,.505,oeRun)*mix(.2,1.,smoothstep(120.,700.,d)),oeScar=1.-smoothstep(.315,.385,oeRun);
      float oeBroken=smoothstep(.34,.47,texture2D(stone,vec2(wp.z+wp.x*.7,bedding*1.9)*.0043).g);
      float oeRelief=.36*oeA.x+.20*oeB.x-(.46*oeA.y+.27*oeB.y)*(.25+.75*oeBroken);
      vec3 oeStrata=vec3(1.+oeRelief)*mix(vec3(1.),vec3(.62,.64,.68),oeStain*.75)*(1.+.20*oeScar);
      oeStrata=mix(vec3(1.),oeStrata,oeBare);

      vec3 underfoot=texture2D(earth,wp.xz*.13).rgb;
      float alpineFloor=(1.-rockMix)*(1.-snow)*smoothstep(.47,.89,n.y)
                        *(1.-smoothstep(430.,1350.,d))*smoothstep(170.,470.,wp.y);
      if(alpineFloor>.001)rgb=mix(rgb,tundraColour(earth,wp,n,rgb,d),.72*alpineFloor);
      float soilTexture=dot(underfoot,vec3(.30,.55,.15));
      rgb*=1.+(1.-rockMix)*closeup*.65*(soilTexture-.38);
      // Pale open ground is limestone scree. The survey's smooth pale pixels read as
      // snow or paint from close by, so break them into stone at metre scales.
      float paleScree=smoothstep(.46,.68,dot(rgb,vec3(.27,.60,.13)))*(1.-vegetation)*(1.-.85*rockMix)*(1.-snow)
                  *smoothstep(3.,14.,wp.y)*(1.-smoothstep(600.,1900.,d));
      if(paleScree>.002){
        float blocks=dot(texture2D(stone,wp.xz*.043+vec2(.17,.43)+wp.y*.011).rgb,vec3(.28,.55,.17));
        float grit=dot(texture2D(stone,mat2(.8,-.6,.6,.8)*wp.xz*.19).rgb,vec3(.28,.55,.17));
        float broken=clamp(1.+2.6*(blocks-.43)+1.9*(grit-.43),.56,1.30);
        rgb=mix(rgb,vec3(dot(rgb,vec3(.27,.60,.13)))*vec3(1.,.99,.965)*broken*.81,paleScree*.92);
      }
      float woodland=vegetation*(1.-smoothstep(230.,570.,wp.y));
      float meadow=(1.-rockMix)*(1.-snow)*smoothstep(.52,.91,n.y);
      rgb=regionalSoil(groundScan,wp,n,rgb,sun,d,woodland,1.-smoothstep(1.4,20.,abs(wp.y)),meadow);
      // Register the field photography to the actual visible side of the eastern
      // limestone wall. The packed ray range excludes hidden or outward-facing rock.
      float wallCoverage=0.;
      vec3 registeredWall=vec3(0.);
      if(wp.x>150.&&wp.x<3900.&&wp.z> -1500.&&wp.z<2600.&&wp.y>2.&&n.y<.91){
        vec3 ray=wp-vec3(-1104.492216,265.032841,350.411864);
        float range=length(ray.xz),heading=degrees(atan(ray.x,-ray.z));
        float u0=(heading-87.1353882)/229.6404732;
        float u=u0/(1.-.00564685*u0*u0);
        float row=267.4484402-6.9704107*degrees(ray.y/range)+(.00761974-.03737476*u)*u*1600.;
        vec2 wallUv=vec2(((u+.5)*8192.-3100.)/2680.,1.-(row*5.12-420.)/1530.);
        float edge=min(min(wallUv.x,wallUv.y),min(1.-wallUv.x,1.-wallUv.y));
        if(edge>0.){
          vec4 observed=texture2D(wallPhotograph,wallUv);
          float facing=dot(n,normalize(-ray));
          float photographedRange=(observed.a*255.-1.)*(7000./254.);
          float visibility=smoothstep(0.,.048,edge)*smoothstep(.12,.64,facing);
          visibility*=1.-smoothstep(42.,137.,abs(photographedRange-range));
          float bareRock=smoothstep(.15,.62,rockMix)*(1.-smoothstep(.53,.84,n.y));
          // A picture taken from across the valley smears into soft shapes close up.
          visibility*=mix(.25,1.,smoothstep(90.,480.,d));
          wallCoverage=visibility*bareRock*smoothstep(8.,40.,wp.y)*(1.-snow*.72)*(1.-vegetation*.28);
          registeredWall=observed.rgb;
          rgb=mix(rgb,registeredWall*(.92+.24*detail),wallCoverage*.91);
        }
      }
      lum=dot(rgb,vec3(.27,.60,.13));
      vec2 vd=(wp.xz+4000.)/8000.;
      float area=1.-smoothstep(.482,.500,max(abs(vd.x-.5),abs(vd.y-.5)));
      vec2 visibility=texture2D(sunMask,vec2(vd.x,1.-vd.y)).rg;
      float exposure=mix(.86,visibility.x,area);
      vec3 karst=texture2D(karstLight,clamp(surveyUv,0.,1.)).rgb;
      exposure=mix(exposure,karst.r,surveyWeight*.82);
      float skyView=mix(mix(.97,visibility.y,area),karst.g, surveyWeight*.92);
      // Hollow limestone gullies admit less blue sky than sun-facing noses.
      float jointShadow=1.-karst.b*surveyWeight*(.17+.20*rockMix);
      rgb*=jointShadow;
      vec3 tangent=normalize(vec3(n.z+.0001,0.,-n.x));
      vec3 detailN=normalize(n+rockMix*.77*(tangent*mineralNormal.x+cross(n,tangent)*mineralNormal.y));
      // Bare stone has a harder terminator than turf.
      float oeFacing=dot(detailN,sun);
      float diffuse=clamp(mix(.23+.83*oeFacing,.07+1.08*oeFacing,rockMix*.8),0.,1.);
      float irradiance=exposure*diffuse;
      // The aerial source already contains terrain light and contact shadows. Preserve them and grade the evening light.
      rgb=mix(rgb,vec3(lum),.055);
      rgb=pow(max(rgb,vec3(0.)),vec3(.89));
      vec3 skyFill=vec3(.59,.69,.82)*(.65+.35*skyView);
      // Skylight comes from above: ledges stay pale and undercuts dark even
      // where no direct sun reaches, and the shade is not a flat smear.
      skyFill*=mix(1.,.74+.74*max(detailN.y,0.),rockMix*(1.-.6*exposure));
      skyFill*=1.+.16*(1.-exposure);
      vec3 wallBounce=vec3(.062,.035,.019)*(1.-skyView);
      rgb*=skyFill+wallBounce+irradiance*vec3(.96,.61,.29);
      if(rockMix>.20){
        float mica=max(dot(detailN,normalize(sun+normalize(cameraPosition-wp))),0.);
        rgb+=vec3(.09,.079,.066)*rockMix*exposure*pow(mica,23.)*smoothstep(.25,.71,detail);
      }
      if(wallCoverage>.01){
        // The field photo carries the metre-scale fracture pattern. The survey
        // normal and current light determine warm ledges and blue shaded clefts.
        float diffuseWall=clamp(.26+.74*dot(normalize(norm),sun),.08,1.);
        vec3 wallLight=vec3(.63,.70,.83)*(.83+.17*skyView)+vec3(.66,.39,.18)*diffuseWall*mix(.49,1.,exposure);
        rgb=mix(rgb,registeredWall*wallLight*(1.02+.06*detail),wallCoverage*.97);
      }
      rgb+=vec3(.012,.019,.029)*(1.-exposure);
      rgb*=oeStrata;
      // Blue sky fill alone turned shaded scree the colour of old ice.
      rgb=mix(rgb,vec3(dot(rgb,vec3(.27,.60,.13)))*vec3(1.05,1.,.91),.75*paleScree);
      float peak=max(rgb.r,max(rgb.g,rgb.b));
      if(peak>.74)rgb*= (.74+(peak-.74)/(1.+2.4*(peak-.74)))/peak;
      /* landscape swiss */
      // Eastern wall and its foot within a few hundred metres: jointed limestone,
      // black seeps, ochre rockfall scars, turf, scree and broken rock.
      float oeqPx=max(length(fwidth(wp)),.001);
      // The same cliff runs on north round the end of the lake. That stretch
      // lies behind and below the opening lake view, which keeps its picture.
      float oeqNorth=smoothstep(385.,440.,wp.x)*smoothstep(-380.,-310.,wp.z)*(1.-smoothstep(430.,520.,wp.z))
                    *(1.-smoothstep(1260.,1500.,d));
      float oeqRange=max((1.-smoothstep(640.,900.,d))*smoothstep(230.,430.,wp.z),oeqNorth)
                    *smoothstep(25.,70.,d)*smoothstep(2.5,9.,wp.y)
                    *(1.-smoothstep(400.,450.,wp.y))*smoothstep(150.,400.,wp.x);
      if(oeqRange>.002){
        float oeqS=axis>.5?wp.z:wp.x;
        float oeqA=oeqNoise(wp.xz*.055+wp.y*.03),oeqB=oeqNoise(vec2(oeqS,wp.y)*.31);
        float oeqTear=(oeqA-.5)*.20+(oeqB-.5)*.12;
        float oeqWall=1.-smoothstep(.655,.695,n.y+oeqTear);
        float oeqFootArea=smoothstep(780.,830.,wp.x)*(1.-smoothstep(1130.,1190.,wp.x))
          *smoothstep(520.,580.,wp.z)*(1.-smoothstep(880.,940.,wp.z))*smoothstep(90.,170.,d);
        vec2 oeqSun=normalize(sun.xz);
        vec3 oeqSky=vec3(.605,.645,.70)*(.66+.34*skyView);
        vec3 oeqBeam=vec3(.93,.80,.64)*exposure;
        float oeqGrit=clamp(1.+.55*(dot(grain,vec3(.28,.55,.17))/.41-1.),.68,1.32);
        vec3 oeqScan=mix(texture2D(strata,uvZ*vec2(.041,.047)).rgb,texture2D(strata,uvX*vec2(.041,.047)).rgb,axis);
        float oeqCrack=clamp(1.+1.3*(dot(oeqScan,vec3(.3,.59,.11))/.66-1.),.42,1.3);
        if(oeqWall>.002){
          // Grey limestone with no world grid to line up into hatching: beds of
          // uneven thickness that fold, ledges that start and stop, and broken
          // blocks of irregular shape. Each scale leaves before it can alias.
          float along=dot(wp.xz,vec2(.45,.89));
          float fold=(oeqNoise(wp.xz*.011+4.)-.5)*15.+(oeqNoise(wp.xz*.043+9.)-.5)*5.;
          vec3 q=wp+(vec3(oeqNoise(wp.yz*.13),oeqNoise(wp.xz*.11),oeqNoise(wp.xy*.13))-.5)*vec3(4.,2.4,4.);
          float level=q.y+.07*q.x+.035*q.z+fold;
          vec3 bed=oeqBedAt(level),thin=oeqBedAt(level*3.3+(oeqNoise(wp.xz*.071)-.5)*11.+40.);
          float id=bed.x,g=oeqHash(vec3(id,2.,9.)),gUp=oeqHash(vec3(id+1.,2.,9.));
          float ledgeRun=smoothstep(.38,.62,oeqNoise(wp.xz*.052+id*13.7));
          float reach=.6+3.2*abs(gUp-g)*(.45+1.1*oeqNoise(wp.xz*.17+id*5.1));
          float edge=max(oeqPx*.7,.2);
          float nearTop=ledgeRun*(1.-smoothstep(2.5,5.,oeqPx));
          float under=(1.-smoothstep(reach*.25-edge,reach*1.2+edge,bed.z))*nearTop*smoothstep(.02,.45,gUp-g);
          float tread=(1.-smoothstep(reach*.55-edge,reach*.55+edge,bed.z))*nearTop*smoothstep(.02,.45,g-gUp);
          float seenBig=1.-smoothstep(1.6,3.6,oeqPx),seenSmall=1.-smoothstep(.55,1.3,oeqPx);
          vec4 big=oeqBreak(vec3(q.x/8.5,level/5.2+id*1.37,q.z/8.5));
          vec4 small=oeqBreak(q/vec3(2.9,2.1,2.9)+17.);
          vec3 tilt=(big.xyz-.5)*vec3(1.05,.8,1.05)*seenBig*smoothstep(0.,.22,big.w)
                    +(small.xyz-.5)*.60*seenSmall*smoothstep(0.,.3,small.w);
          vec3 nF=normalize(n+tilt+(tangent*mineralNormal.x+cross(n,tangent)*mineralNormal.y)*.16
                            +vec3(0.,1.4*tread,0.));
          // Upright joints, each leaning its own way and ending with its bed.
          float js=(along+(oeqNoise(wp.xz*.09+wp.y*.13)-.5)*3.4+(g-.5)*.7*bed.y)/6.7+id*.373;
          float jn=floor(js),jd=abs(fract(js)-.5-(oeqHash(vec3(jn,id,4.))-.5)*.6)*6.7;
          float crack=clamp((.09+.30*oeqHash(vec3(jn,id,8.))-jd)/max(oeqPx,.12)+.5,0.,1.)
                      *step(.62,oeqHash(vec3(jn,id,6.)))*(1.-smoothstep(1.,2.4,oeqPx));
          float tone=oeqNoise(vec2(along*.021+id*3.1,level*.085))*.55+oeqHash(vec3(id,7.,3.))*.45;
          vec3 alb=mix(vec3(.395,.413,.432),vec3(.575,.580,.576),smoothstep(.28,.74,tone));
          // Weathered ochre in places, strongest where a block has fallen away.
          float och=smoothstep(.60,.79,oeqNoise(wp.xz*.021+wp.y*.014+31.)*.64+oeqNoise(vec2(along*.10,wp.y*.085))*.36);
          alb=mix(alb,vec3(.505,.455,.375),och*(.42+.34*max(under,smoothstep(.55,.85,big.x))));
          float grain=oeqNoise(vec2(along*1.1+wp.y*.3,wp.y*.8))-.5;
          alb*=(.94+.12*mix(.5,big.y,seenBig))*(.95+.10*mix(.5,small.y,seenSmall))
               *(.93+.14*oeqHash(vec3(thin.x,3.,1.))*(1.-smoothstep(.8,1.8,oeqPx))+.07*smoothstep(.8,1.8,oeqPx))
               *(1.+.20*grain*(1.-smoothstep(.5,1.2,oeqPx)))*oeqGrit;
          // Fine partings between the thin beds, broken along the face.
          float parting=(1.-smoothstep(.0,.55+oeqPx*2.6,thin.z))*smoothstep(.46,.68,oeqNoise(wp.xz*.14+thin.x*7.7))
                        *(1.-smoothstep(.7,1.7,oeqPx));
          // Water comes down the face: dark seeps and pale washed stripes.
          float drip=along+(oeqNoise(wp.xz*.05+wp.y*.021)-.5)*11.;
          float run=oeqNoise(vec2(drip*.33,wp.y*.009))*.6+oeqNoise(vec2(drip*.11+31.,wp.y*.006))*.4;
          float seep=smoothstep(.55,.73,run+(oeqB-.5)*.09)*smoothstep(.28,.58,oeqNoise(vec2(drip*.04,wp.y*.022+9.)));
          float wash=smoothstep(.48,.74,oeqNoise(vec2(drip*.075+3.,wp.y*.004)));
          alb*=mix(vec3(1.),vec3(.76,.775,.80),wash*.62)*mix(vec3(1.),vec3(.36,.385,.41),seep*.78);
          float hollow=clamp(under*.56+crack*.34+parting*.22,0.,.80);
          vec3 beam=vec3(.865,.805,.725)*exposure;
          vec3 rock=alb*(oeqSky*(.70+.42*max(nF.y,0.))*(1.-hollow)
                        +beam*max(dot(nF,sun),0.)*1.18*(1.-.72*under)*(1.-.45*crack)*(1.-.30*parting));
          rock+=alb*oeqSky*tread*.20;
          float tuft=tread*smoothstep(.45,.62,oeqNoise(wp.xz*.33+wp.y*.19));
          vec3 leaf=mix(vec3(.11,.16,.065),vec3(.29,.30,.14),oeqNoise(vec2(along,wp.y)*1.7))*(oeqSky+oeqBeam*.7);
          // Round the north end the survey's green ledges stay green.
          float ledgeTurf=smoothstep(.012,.045,oeqPhoto.g-oeqPhoto.r*.99+(oeqB-.5)*.04)
                         *smoothstep(.34,.56,n.y)*(1.-smoothstep(230.,430.,wp.z));
          rgb=mix(rgb,mix(rock,leaf,clamp(tuft,0.,1.)),oeqRange*oeqWall*(1.-.85*ledgeTurf));
        }
        float oeqLay=oeqRange*oeqFootArea*(1.-oeqWall);
        if(oeqLay>.002){
          float sward=smoothstep(.004,.022,oeqPhoto.g-oeqPhoto.r*.99+(oeqA-.5)*.07+(oeqB-.5)*.05);
          sward=max(sward,smoothstep(.79,.83,n.y+oeqTear)*smoothstep(.47,.53,oeqNoise(wp.xz*.085+11.)));
          float rubble=smoothstep(.50,.54,oeqNoise(wp.xz*.042+3.)*.68+oeqB*.32);
          vec3 g=vec3(wp.x,0.,wp.z)+vec3(oeqNoise(wp.xz*.8)-.5,0.,oeqNoise(wp.xz*.8+9.)-.5)*1.7;
          float stoneH=oeqStand(g,vec3(1.7,9.,1.7));
          float thrown=max(oeqStand(g+vec3(oeqSun.x,0.,oeqSun.y)*.6,vec3(1.7,9.,1.7))-stoneH,0.);
          vec3 scree=mix(vec3(.27,.27,.26),vec3(.60,.585,.535),stoneH)*oeqGrit*(1.-.72*clamp(thrown*1.9,0.,1.));
          vec3 gq=wp+(vec3(oeqNoise(wp.xz*.19),oeqNoise(wp.xz*.23+4.),oeqNoise(wp.xz*.21+8.))-.5)*vec3(5.,2.,5.);
          vec4 lump=oeqSteps(gq,vec3(5.5,4.,5.5),oeqSun,max(.3,oeqPx*.6));
          vec3 cg=oeqCell(gq,vec3(5.5,4.,5.5));
          vec3 block=vec3(.45,.45,.43)*(.80+.42*oeqHash(cg+3.))*oeqCrack*oeqGrit*(1.-.55*lump.y)*(1.-.45*lump.w);
          float tussock=oeqNoise(wp.xz*1.25),patchy=oeqNoise(wp.xz*.27+5.);
          vec3 turf=mix(vec3(.12,.17,.065),vec3(.34,.33,.15),smoothstep(.34,.72,patchy))*(.62+.76*tussock)*mix(1.,oeqGrit,.8);
          vec3 lay=mix(mix(scree,block,rubble),turf,sward);
          vec3 tiltG=(vec3(oeqHash(cg+11.),0.,oeqHash(cg+37.))-vec3(.5,0.,.5))*.9*rubble*(1.-sward);
          vec3 nG=normalize(n+tiltG+vec3(tussock-.5,0.,patchy-.5)*.7*sward);
          lay*=oeqSky*(.70+.40*max(nG.y,0.))+oeqBeam*max(dot(nG,sun),0.)*1.15*mix(.45,1.,max(sward,lump.x));
          rgb=mix(rgb,lay,oeqLay);
        }
        // Spray from the eastern cascade keeps the rock below it dark and glossy.
        float wet=(1.-smoothstep(7.,28.,abs(wp.z-634.+(oeqA-.5)*17.+(oeqB-.5)*7.)))
          *smoothstep(928.,952.,wp.x)*(1.-smoothstep(1100.,1145.,wp.x))*(1.-smoothstep(170.,215.,wp.y));
        rgb*=mix(vec3(1.),vec3(.42,.47,.54),wet*.92*oeqRange);
      }
      // East delta: the falls' streams spread limestone gravel across the flat,
      // with braided channels, turf between them, fallen blocks and a wet rim.
      float oeqFan=smoothstep(425.,465.,wp.x)*(1.-smoothstep(830.,890.,wp.x))*smoothstep(420.,480.,wp.z)
        *(1.-smoothstep(900.,960.,wp.z))*(1.-smoothstep(13.,24.,wp.y+(oeqNoise(wp.xz*.04)-.5)*9.))
        *smoothstep(.76,.88,n.y)
        // Near only, except where the joined shore is new ground the photograph calls lake.
        *max(1.-smoothstep(520.,650.,d),(1.-smoothstep(660.,720.,wp.x))*smoothstep(525.,560.,wp.z))
        // The finished ground beside the eastern stream is left as it was up close.
        *max(smoothstep(130.,210.,d),1.-smoothstep(690.,740.,wp.x));
      if(oeqFan>.002){
        float fanPx=max(length(fwidth(wp)),.001),near_=1.-smoothstep(1.3,3.,fanPx);
        float grit=clamp(1.+.62*(dot(grain,vec3(.28,.55,.17))/.41-1.),.64,1.36);
        vec2 sunAt=normalize(sun.xz);
        float bend=oeqNoise(wp.xz*.021)*34.+oeqNoise(wp.xz*.09)*7.;
        float across=dot(wp.xz,vec2(.8,-.6))+bend,down=dot(wp.xz,vec2(.6,.8));
        float braid=abs(oeqNoise(vec2(across*.048,down*.008))-.5);
        float rill=abs(oeqNoise(vec2(across*.13+7.,down*.022))-.5);
        float bar=1.-smoothstep(.075,.135,min(braid,rill*1.5)+(oeqNoise(wp.xz*.33)-.5)*.05);
        float pebble=oeqStand(vec3(wp.x,0.,wp.z),vec3(1.3,9.,1.3));
        vec3 gravel=mix(vec3(.40,.39,.355),vec3(.62,.60,.54),oeqNoise(wp.xz*.11+vec2(3.,8.)))
          // One-colour cells smaller than a few pixels read as camouflage.
          *mix(1.,.62+.76*pebble,.6*(1.-smoothstep(.3,.8,fanPx)))*(.86+.28*oeqNoise(wp.xz*.55))*grit;
        float tussock=oeqNoise(wp.xz*1.1),patchy=oeqNoise(wp.xz*.043+2.)*.62+oeqNoise(wp.xz*.19)*.38;
        float sward=(1.-bar)*smoothstep(.32,.57,patchy+(tussock-.5)*.12)*smoothstep(1.1,2.1,wp.y+(tussock-.5));
        vec3 turf=mix(vec3(.21,.27,.12),vec3(.43,.41,.19),smoothstep(.34,.70,oeqNoise(wp.xz*.12+11.)))
          *(.78+.44*tussock)*mix(1.,grit,.7);
        vec3 lay=mix(gravel,turf,sward);
        // Green alder and willow clumps on the older ground, with their shade.
        // Rounded from smooth noise: square cells turned into camouflage from the air.
        float grove=smoothstep(.50,.64,oeqNoise(wp.xz*.031+19.))*(1.-bar)*smoothstep(1.4,2.6,wp.y)
          *(1.-smoothstep(1.6,3.6,fanPx));
        vec2 shadeAt=wp.xz+sunAt*1.9;
        float bush=smoothstep(.57,.67,oeqNoise(wp.xz*.29+31.)*.68+oeqNoise(wp.xz*.97)*.32)*grove;
        float bushShade=smoothstep(.57,.67,oeqNoise(shadeAt*.29+31.)*.68+oeqNoise(shadeAt*.97)*.32)*grove*(1.-bush);
        lay*=1.-.36*bushShade;
        lay=mix(lay,vec3(.11,.17,.07)*(.6+.9*oeqNoise(wp.xz*1.7))+vec3(.02)*grit,bush);
        // Blocks off the walls: thickest toward the cliff foot, scattered elsewhere.
        vec3 rockAt=vec3(wp.x,0.,wp.z)+vec3(oeqNoise(wp.xz*.7)-.5,0.,oeqNoise(wp.xz*.7+9.)-.5)*2.2;
        float thick=.955-.15*smoothstep(700.,830.,wp.x+(patchy-.5)*90.)-.05*smoothstep(.5,.7,oeqNoise(wp.xz*.035+5.));
        float blockId=oeqStand(rockAt,vec3(2.6,9.,2.6));
        float block=step(thick,blockId)*near_;
        float cast_=step(thick,oeqStand(rockAt+vec3(sunAt.x,0.,sunAt.y)*1.5,vec3(2.6,9.,2.6)))*near_*(1.-block);
        lay*=1.-.40*cast_;
        lay=mix(lay,mix(vec3(.46,.455,.43),vec3(.70,.68,.62),fract(blockId*17.))*grit,block);
        // Meltwater in the braids, pale with glacial flour, in a darker damp bed.
        float damp=(1.-smoothstep(.014,.034,braid))*(1.-block);
        lay*=1.-.34*damp;
        lay=mix(lay,vec3(.25,.40,.42),(1.-smoothstep(.005,.012,braid))*(1.-block)*.85);
        float soak=1.-smoothstep(.40,1.25,wp.y+(oeqNoise(wp.xz*.3)-.5)*.6);
        lay*=mix(vec3(1.),vec3(.52,.56,.60),soak*(1.-.55*block));
        lay+=vec3(.20,.23,.25)*soak*smoothstep(.72,.90,oeqNoise(wp.xz*1.6))*(.4+pebble);
        vec3 lift=normalize(n+vec3(tussock-.5,0.,oeqNoise(wp.xz*.6)-.5)*(.30+.55*sward));
        lay*=vec3(.605,.645,.70)*(.66+.34*skyView)*(.74+.42*max(lift.y,0.))+vec3(.93,.80,.64)*exposure*max(dot(lift,sun),0.)*1.25;
        rgb=mix(rgb,lay,oeqFan);
      }
      // The survey flew at high water, so the flat beside the western shore
      // shows lake in the photograph. It is meadow above the cobble strand.
      float oeqStrand=(1.-smoothstep(-330.,-290.,wp.x))*smoothstep(1.6,2.8,wp.y+1.3*oeqNoise(wp.xz*.13)-.65)
                     *(1.-smoothstep(15.,21.,wp.y))*smoothstep(.86,.93,n.y)*(1.-smoothstep(450.,750.,d));
      if(oeqStrand>.002){
        float patchy=oeqNoise(wp.xz*.085)*.62+oeqNoise(wp.xz*.47)*.38;
        vec3 sod=mix(vec3(.16,.23,.08),vec3(.42,.40,.17),smoothstep(.36,.70,patchy))*(.78+.44*oeqNoise(wp.xz*1.9));
        rgb=mix(rgb,sod*(.72+.60*max(dot(n,sun),0.)),oeqStrand);
      }
      gl_FragColor=vec4(aerial(rgb,d),1.);
    }`;
  function terrainMaterial(photo) {
    const material=new THREE.ShaderMaterial({
      uniforms:{wallPhotograph:{value:wallPhotograph},groundScan:{value:fieldGround},karstLight:{value:karstLight},photo:{value:photo},stone:{value:stone},normalMap:{value:stoneNormal},earth:{value:earth},
        sunMask:{value:visibility},strata:{value:strata},strataNormal:{value:strataNormal},surveyNormals:{value:surveyNormals},sun:{value:sun}},
      vertexShader:alpineVertex,fragmentShader:alpineFragment
    });
    scene.userData.geodata?.spectral?.ground(material,'float lum=dot(rgb', {
      color:'rgb',point:'wp.xz',protection:'smoothstep(2.,19.,wp.y)*smoothstep(.44,.84,n.y)'
    });
    return material;
  }
  // The native ground is hidden east of the east survey's west edge, and its own
  // triangles run a little above or below that edge. Keep their profile along it.
  const seamX=landmarkTerrain?.rect[0],seam=new Map();
  function keepSeam(g){
    const p=g.attributes.position.array,ix=g.index.array;
    for(let f=0;f<ix.length;f+=3){
      const a=3*ix[f],b=3*ix[f+1],c=3*ix[f+2];
      if(Math.min(p[a],p[b],p[c])>=seamX||Math.max(p[a],p[b],p[c])<seamX)continue;
      const cut=[];
      for(const [i,j] of [[a,b],[b,c],[c,a]]){
        const di=p[i]-seamX,dj=p[j]-seamX;
        if(di===0)cut.push([p[i+2],p[i+1]]);
        else if(di*dj<0){const t=di/(di-dj);cut.push([p[i+2]+(p[j+2]-p[i+2])*t,p[i+1]+(p[j+1]-p[i+1])*t]);}
      }
      if(cut.length!==2)continue;
      for(let k=Math.floor(Math.min(cut[0][0],cut[1][0])/16);k<=Math.floor(Math.max(cut[0][0],cut[1][0])/16);k++){
        if(!seam.has(k))seam.set(k,[]);seam.get(k).push(cut);
      }
    }
  }
  function seamGround(z){
    for(const [[za,ya],[zb,yb]] of seam.get(Math.floor(z/16))||[])
      if(z>=Math.min(za,zb)-.001&&z<=Math.max(za,zb)+.001)return Math.abs(zb-za)<.001?Math.max(ya,yb):ya+(yb-ya)*(z-za)/(zb-za);
    return null;
  }
  function seamBends(lo,hi){
    const at=[];
    for(let k=Math.floor(lo/16);k<=Math.floor(hi/16);k++)for(const cut of seam.get(k)||[])for(const [z] of cut)if(z>lo&&z<hi)at.push(z);
    return at;
  }
  function patch(minX,minZ,side,steps,material,isRegional,hole,photoTile) {
    for(const [survey,materials] of groundMaterials){
      const [l,t,r,b]=survey.rect;
      if(minX<r&&minX+side>l&&minZ<b&&minZ+side>t)materials.add(material);
    }

    const n=steps+1,count=n*n;
    const positions=new Float32Array(count*3), normals=new Float32Array(count*3), uvs=new Float32Array(count*2);
    const indices=count<65536?new Uint16Array(steps*steps*6):new Uint32Array(steps*steps*6);
    let indexCount=0;
    for(let j=0;j<n;j++)for(let i=0;i<n;i++){
      const k=j*n+i,x=minX+side*i/steps,z=minZ+side*j/steps;
      const y=elevation(x,z), delta=isRegional?31.25:Math.min(8,side/steps);
      positions[3*k]=x;positions[3*k+1]=y;positions[3*k+2]=z;
      const gx=elevation(x-delta,z)-elevation(x+delta,z),gz=elevation(x,z-delta)-elevation(x,z+delta);
      const inv=1/Math.hypot(gx,2*delta,gz);
      normals[3*k]=gx*inv;normals[3*k+1]=2*delta*inv;normals[3*k+2]=gz*inv;
      uvs[2*k]=isRegional?(x+16000)/32000:i/steps;
      uvs[2*k+1]=isRegional?(16000-z)/32000:1-j/steps;
      if(side===500){uvs[2*k]=x/2000;uvs[2*k+1]=1-z/2000;}
      if(photoTile){uvs[2*k]=(x-photoTile[0])/2000;uvs[2*k+1]=1-(z-photoTile[1])/2000;}
      const cut=hole&&x>=hole[0]&&x<hole[2]&&z>=hole[1]&&z<hole[3];
      if(i<steps&&j<steps&&!cut){
        const q=indexCount;indexCount+=6;
        indices[q]=k;indices[q+1]=k+n;indices[q+2]=k+1;
        indices[q+3]=k+n;indices[q+4]=k+n+1;indices[q+5]=k+1;
      }
    }
    const g=new THREE.BufferGeometry();
    g.setAttribute('position',new THREE.BufferAttribute(positions,3));
    g.setAttribute('normal',new THREE.BufferAttribute(normals,3));
    g.setAttribute('uv',new THREE.BufferAttribute(uvs,2));
    g.setIndex(new THREE.BufferAttribute(indices.subarray(0,indexCount),1));
    scene.userData.flightGround?.refine(THREE,g,elevation,steps,steps);g.computeBoundingSphere();
    if(minX<seamX&&minX+side>=seamX&&minZ<landmarkTerrain.rect[3]&&minZ+side>landmarkTerrain.rect[1])keepSeam(g);
    const mesh=new THREE.Mesh(g,material);
    mesh.userData.reliefBase=true;
    mesh.userData.terrainCaster=true;
    scene.add(mesh);
  }
  const farMaterial=terrainMaterial(texture('high-alps.jpg'));
  for(let j=0;j<8;j++)for(let i=0;i<8;i++){
    if(i>=3&&i<=4&&j>=3&&j<=4)continue;
    patch(-16000+i*4000,-16000+j*4000,4000,140,farMaterial,true);
  }
  for(let j=0;j<4;j++)for(let i=0;i<4;i++){
    // 8 metre flight-basin vertices; distant survey panels retain coarser relief for stable frame times.
    const inner=i>0&&i<3&&j>0&&j<3;
    const x=-4000+i*2000,z=-4000+j*2000;
    const mat=terrainMaterial(texture('alpine-'+j+'-'+i+'.jpg'));
    if(eastWall && x===0 && z===0){
      for(let v=0;v<4;v++)for(let u=0;u<4;u++) {
        const detailed=(u===1||u===2)&&v<2;
        patch(u*500,v*500,500,detailed?250:64,mat,false);
      }
    }else{
      const localLidar=lidar&&i===1&&j===1?lidar.bounds:null;
      patch(x,z,2000,inner?250:125,mat,false,localLidar);
      if(localLidar){
        const [west,north,east]=localLidar;
        patch(west,north,east-west,east-west,mat,false,null,[x,z]);
      }
    }
  }
  const outline = new THREE.Shape(shore.slice(0,-1).map(p=>new THREE.Vector2(p.x,-p.z)));
  const lake = new Water(new THREE.ShapeGeometry(outline),{
    textureWidth:1024,textureHeight:704,waterNormals:texture('waternormals.jpg',true),
    sunDirection:sun,sunColor:0xffdfac,waterColor:0x377e89,distortionScale:.56,fog:true
  });
  lake.position.y=.18;lake.rotation.x=-Math.PI/2;lake.material.uniforms.size.value=2.65;
  scene.add(lake);

  const clock={value:0};
  const waterfalls=window.makeWaterfallSystem(THREE,scene,{clock,ground:elevation,level:lake.position.y,sun,texture,sky:skyMap});
  // Meltwater courses surveyed on the south and east walls of Oeschinensee.
  const rivers=[
    [[369,1730],[379,1560],[399,1395],[425,1220],[435,1115],[458,1008],[466,953],[478,883],[479,834],[492,776],[498,739]],
    [[720,1680],[720,1540],[690,1430],[662,1320],[613,1210],[568,1128],[531,1044],[504,1020],[480,1009],[458,1008]],
    [[1934,927],[1882,918],[1863,908],[1820,899],[1771,896],[1731,863],[1703,847],[1682,841],[1639,813],[1615,804],[1595,786],[1548,769],[1538,770],[1537,765],[1518,760],[1494,745],[1477,743],[1470,752],[1462,753],[1454,768],[1459,780],[1458,788],[1439,804],[1428,795],[1413,796],[1386,775],[1384,767],[1367,770],[1353,765],[1338,769],[1295,717],[1280,714],[1275,710],[1266,711],[1260,705],[1250,706],[1236,697],[1227,697],[1221,689],[1163,669],[1131,646],[1113,637],[1093,634],[1087,637],[1089,646],[1064,655],[1055,654],[1040,640],[1033,645],[1016,647],[1000,649]]
  ];
  waterfalls.chute('Fründen Falls',rivers[0],14,{pool:true});
  waterfalls.chute('Fründen tributary',rivers[1],8,{pool:false});
  waterfalls.chute('Eastwall headwaters',rivers[2],12,{pool:false});
  // swissTLM3D channel CH0017910000 descends southeast of the older course.
  // The two low-stage outlets follow dark braids visible in the 1999/2000
  // SWISSIMAGE archive. Their widths depend on the modeled summer flow.
  waterfalls.chute('Eastwall Cascade',[[1000,649],[992,647],[983,649],[982,660],[973,666],[969,664],[957,659],[955,655],[954,647],[947,641],[945,641],[935,632],[932,626],[931,618],[923,610],[914,603],[902,592]],8.8,{pool:false,foamRunout:9});
  waterfalls.chute('Eastwall fan stream',[[902,592],[896,590],[890,587],[885,583],[879,578],[875,573],[871,568],[869,562],[867,556]],5.2,{pool:false});
  waterfalls.chute('Eastwall west braid',[[867,556],[863,549],[859,545],[852,543],[846,542],[841,539],[835,533],[832,528],[824,524],[818,521],[811,519],[805,515],[801,510],[797,504],[791,498],[786,492],[781,489],[775,484],[769,480],[765,476]],2.3,{poolLevel:lake.position.y});
  waterfalls.chute('Eastwall north braid',[[867,556],[873,551],[877,548],[877,542],[874,535],[871,530],[868,523],[865,515],[866,508],[869,502],[870,496],[871,488],[870,483],[865,475],[861,468],[857,460],[853,453],[852,447],[849,442],[844,435],[840,429],[837,424],[835,421]],3.4,{poolLevel:lake.position.y});
  waterfalls.couple(lake);
  // Weathered cobbles and driftwood lie along the western strand, where the
  // lake leaves them as it falls from its spring height.
  {
    let spin=4211;const roll=()=>((spin=(Math.imul(spin,1664525)+1013904223)>>>0)/4294967296);
    const stoneForm=new THREE.IcosahedronGeometry(1,1),corner=stoneForm.attributes.position,lump=new THREE.Vector3();
    for(let i=0;i<corner.count;i++){lump.fromBufferAttribute(corner,i);
      lump.multiplyScalar(1+.22*Math.sin(lump.x*7.1+lump.y*3.3)*Math.sin(lump.z*5.7));corner.setXYZ(i,lump.x,lump.y,lump.z);}
    stoneForm.computeVertexNormals();
    const limbForm=new THREE.CylinderGeometry(.62,1,1,8,6),bark=limbForm.attributes.position;
    for(let i=0;i<bark.count;i++){const x=bark.getX(i),y=bark.getY(i),z=bark.getZ(i),a=Math.atan2(z,x);
      const ridge=1+.16*Math.sin(a*5+y*9)+.09*Math.sin(a*3-y*23);
      bark.setXYZ(i,x*ridge+.9*Math.sin(y*3.1),y,z*ridge+.6*Math.sin(y*4.7+1));}
    limbForm.computeVertexNormals();
    const stones=[],limbs=[];
    for(let tries=0;tries<26000&&(stones.length<900||limbs.length<46);tries++){
      const x=-690+roll()*300,z=330+roll()*230,y=elevation(x,z);
      if(!(y>.12&&y<2.6))continue;
      if(limbs.length<46&&y>.5&&y<1.8&&roll()<.05)limbs.push([x,y,z]);
      else if(stones.length<900&&(y<1.7||roll()<.2))stones.push([x,y,z]);
    }
    const place=new THREE.Object3D(),shade=new THREE.Color();
    const cobbles=new THREE.InstancedMesh(stoneForm,new THREE.MeshLambertMaterial({color:0xffffff}),stones.length);
    stones.forEach(([x,y,z],i)=>{const r=.07+.26*roll()*roll();
      place.position.set(x,y+r*.18,z);place.rotation.set(roll()*.5,roll()*6.3,roll()*.5);
      place.scale.set(r*(1+roll()*.5),r*(.48+roll()*.24),r);place.updateMatrix();cobbles.setMatrixAt(i,place.matrix);
      cobbles.setColorAt(i,shade.setRGB(1,.98,.93).multiplyScalar((y<.5?.16:.26)+.22*roll()));});
    cobbles.name='Oeschinensee strand cobbles';cobbles.receiveShadow=true;scene.add(cobbles);
    const wood=new THREE.InstancedMesh(limbForm,new THREE.MeshLambertMaterial({color:0xffffff}),limbs.length*3);
    limbs.forEach(([x,y,z],i)=>{const length=1.1+2.8*roll(),girth=.05+.11*roll(),turn=roll()*6.3;
      for(let k=0;k<3;k++){const branch=k>0,at=branch?(roll()-.35)*length*.6:0;
        const long=branch?length*(.18+.22*roll()):length,thick=branch?girth*.42:girth;
        place.position.set(x+Math.cos(turn)*at,y+girth*.8+(branch?long*.16:0),z-Math.sin(turn)*at);
        place.rotation.set(0,turn+(branch?(k===1?.9:-1.1):0),0);place.rotateZ(Math.PI/2-(branch?.45:.05*(roll()-.5)));
        place.scale.set(thick,long,thick);place.updateMatrix();wood.setMatrixAt(i*3+k,place.matrix);
        wood.setColorAt(i*3+k,shade.setRGB(1,.95,.86).multiplyScalar(.30+.16*roll()));}});
    wood.name='Oeschinensee driftwood';wood.receiveShadow=true;scene.add(wood);
  }
  // The eastern stream leaves its last ledge in mid air and the channel ribbon
  // stops there. Carry it to the scree as loose strands, spray and low cloud.
  {
    const ribbon=scene.getObjectByName('Eastwall headwaters · falling water');
    if(!ribbon)throw new Error('Eastwall headwaters ribbon is missing');
    const at=ribbon.geometry.attributes.position,along=ribbon.geometry.attributes.uv;
    const end=along.getY(at.count-1);let across=0;
    while(across<at.count&&Math.abs(along.getY(at.count-1-across)-end)<.01)across++;
    const path=[],mid=across>>1;
    for(let row=0;row<at.count/across;row++){
      const i=row*across+mid;
      if(along.getY(i)>end-42&&(row%3===0||i>=at.count-across))path.push(new THREE.Vector3().fromBufferAttribute(at,i));
    }
    const lip=path[path.length-1].clone(),foot=new THREE.Vector3(lip.x-8,0,lip.z-.5);
    foot.y=elevation(foot.x,foot.z);
    const height=lip.y-foot.y;
    if(height>2)for(let k=1;k<=24;k++){const s=k/24;
      path.push(new THREE.Vector3(lip.x+(foot.x-lip.x)*s,lip.y-height*(.35*s+.65*s*s),lip.z+(foot.z-lip.z)*s));}
    const run=[0];for(let i=1;i<path.length;i++)run.push(run[i-1]+path[i].distanceTo(path[i-1]));
    const total=run[run.length-1],position=[],uv=[],seed=[],index=[];
    // Two crossed curtains and a thin loose one beside them.
    for(const [ax,az,near,far,shift,key] of [[0,1,7,19,0,0],[1,0,5,13,0,3.7],[0,1,3,8,-8,9.1]]){
      const base=position.length/3,cols=8;
      for(let i=0;i<path.length;i++){const s=run[i]/total,width=near+(far-near)*s*s;
        for(let j=0;j<=cols;j++){const u=j/cols,c=(u-.5)*width+shift*s;
          position.push(path[i].x+ax*c-1.2,path[i].y,path[i].z+az*c);uv.push(u,run[i]);seed.push(key);
          if(i&&j){const q=base+i*(cols+1)+j;index.push(q-cols-2,q-1,q,q-cols-2,q,q-cols-1);}}}
    }
    const strands=new THREE.BufferGeometry();
    strands.setAttribute('position',new THREE.Float32BufferAttribute(position,3));
    strands.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2));
    strands.setAttribute('seed',new THREE.Float32BufferAttribute(seed,1));strands.setIndex(index);
    const grain=`float oeqH(vec2 p){p=fract(p*vec2(.1031,.1030));p+=dot(p,p.yx+33.33);return fract((p.x+p.y)*p.x);}
      float oeqN(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);
        return mix(mix(oeqH(i),oeqH(i+vec2(1.,0.)),f.x),mix(oeqH(i+vec2(0.,1.)),oeqH(i+1.),f.x),f.y);}`;
    const veil=new THREE.Mesh(strands,new THREE.ShaderMaterial({transparent:true,depthWrite:false,side:THREE.DoubleSide,
      uniforms:{time:clock,total:{value:total}},
      vertexShader:`attribute float seed;varying vec2 oeqUv;varying float oeqSeed;
        void main(){oeqUv=uv;oeqSeed=seed;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
      fragmentShader:`uniform float time,total;varying vec2 oeqUv;varying float oeqSeed;
        ${grain}
        void main(){
          float u=oeqUv.x,m=oeqUv.y,s=m/total;
          // Falling parcels speed up, so the strands lengthen on the way down.
          float fall=sqrt(m+6.)*11.;
          float a=oeqN(vec2(u*9.+oeqSeed,fall*.34-time*1.9)),b=oeqN(vec2(u*27.+oeqSeed*3.,fall*.9-time*4.6));
          float strand=a*.64+b*.36;
          float side=min(u,1.-u)+(oeqN(vec2(u*5.+oeqSeed,fall*.55-time*2.3))-.5)*.30;
          float body=smoothstep(.33,.64,strand+.20*(1.-s));
          float alpha=smoothstep(.02,.34,side)*mix(body,.55*body+.22,smoothstep(.7,1.,s))*mix(.96,.74,s)*smoothstep(0.,7.,m);
          if(alpha<.02)discard;
          gl_FragColor=vec4(mix(vec3(.66,.73,.81),vec3(.98,.98,.96),smoothstep(.38,.74,strand)),alpha);}`}));
    veil.name='Eastwall free fall';veil.renderOrder=1;veil.frustumCulled=false;scene.add(veil);
    const centre=[],corner=[],size=[];let spin=91;const roll=()=>((spin=(Math.imul(spin,1664525)+1013904223)>>>0)/4294967296);
    for(let k=0;k<46;k++){
      const low=k<32,up=low?roll()*roll()*12:8+roll()*height*.45,r=low?5+roll()*9:2.5+roll()*4,kind=roll();
      const c=[foot.x-11+(roll()-.6)*(low?30:9),foot.y+up+6,foot.z+6+(roll()-.5)*(low?34:13)];
      for(const [x,y] of [[-1,-1],[1,-1],[1,1],[-1,-1],[1,1],[-1,1]]){centre.push(...c);corner.push(x,y);size.push(r,kind);}
    }
    const puffs=new THREE.BufferGeometry();
    puffs.setAttribute('position',new THREE.Float32BufferAttribute(centre,3));
    puffs.setAttribute('corner',new THREE.Float32BufferAttribute(corner,2));
    puffs.setAttribute('size',new THREE.Float32BufferAttribute(size,2));
    const cloud=new THREE.Mesh(puffs,new THREE.ShaderMaterial({transparent:true,depthWrite:false,
      uniforms:{time:clock},
      vertexShader:`attribute vec2 corner,size;uniform float time;varying vec2 oeqUv;varying float oeqSeed;
        void main(){oeqUv=corner;oeqSeed=size.y*37.;vec4 eye=modelViewMatrix*vec4(position,1.);
          eye.xy+=corner*size.x*(1.+.08*sin(time*.9+size.y*17.));gl_Position=projectionMatrix*eye;}`,
      fragmentShader:`uniform float time;varying vec2 oeqUv;varying float oeqSeed;
        ${grain}
        void main(){
          float wisp=oeqN(oeqUv*2.6+vec2(oeqSeed,-time*.5))*.65+oeqN(oeqUv*7.+vec2(oeqSeed,-time*1.3))*.35;
          float alpha=(1.-smoothstep(0.,1.,length(oeqUv)+(wisp-.5)*1.1))*.34*smoothstep(.20,.80,wisp);
          if(alpha<.01)discard;
          gl_FragColor=vec4(mix(vec3(.74,.79,.86),vec3(.95,.95,.94),wisp),alpha);}`}));
    cloud.name='Eastwall plunge cloud';cloud.renderOrder=2;cloud.frustumCulled=false;scene.add(cloud);
  }
  // Regional canopy sequence is independent of spray density.
  let rng=2480920427;const rand=()=>((rng=(Math.imul(rng,1664525)+1013904223)>>>0)/4294967296);
  // Orthophotos and sky plates are authored in display colour. The mirror
  // buffer stores linear radiance, matching the physically lit rocks and trees.
  scene.traverse(mesh=>{
    const material=mesh.material;
    if(!material?.isShaderMaterial || mesh===lake)return;
    if(!material.uniforms.linearOutput){
      material.uniforms.linearOutput={value:false};
      const code=material.fragmentShader;
      const close=code.lastIndexOf('}');
      material.fragmentShader='uniform bool linearOutput;\n'+code.slice(0,close)+`
        if(linearOutput){
          vec3 c=max(gl_FragColor.rgb,vec3(0.));
          gl_FragColor.rgb=mix(c/12.92,pow((c+.055)/1.055,vec3(2.4)),step(vec3(.04045),c));
        }
      }`;
    }
    mesh.onBeforeRender=(renderer,scene,camera)=>{material.uniforms.linearOutput.value=!!camera.userData.lakeReflection;};
  });
  const lakeLanding=window.makeOeschinenLanding(THREE,scene,texture,elevation,lake,clock);
  const treeData=decode(survey.canopy),trees=[],treeCells=new Map();
  for(let i=0;i<treeData.length;i+=3){
    const x=treeData[i],z=treeData[i+1],h=treeData[i+2]*.1;
    const y=elevation(x,z),seed=rand(),width=h*(.29+.19*seed);
    const slope=Math.hypot(elevation(x+4,z)-elevation(x-4,z),elevation(x,z+4)-elevation(x,z-4))/8;
    // LiDAR returns on cliff edges and glacial water can be mistaken for crowns.
    if(window.parkBuildingAt?.('swiss',x,z)||insideLake(x,z) || slope>1.43 || h<5.8 || lakeLanding.managed(x,z))continue;
    const tree={x,y,z,height:h,width,seed};
    trees.push(tree);
    const key=Math.floor(x/32)*1024+Math.floor(z/32);
    if(!treeCells.has(key))treeCells.set(key,[]);
    treeCells.get(key).push(tree);
  }
  const fusion=scene.userData.geodata?.oeschinen;
  if(fusion){
    fusion.info.measuredPreserved=trees.length;
    fusion.infill((x,z,y)=>{
      if(!Number.isFinite(y)||y<1.7||insideLake(x,z)||lakeLanding.managed(x,z))return false;
      if(Math.hypot(elevation(x+3,z)-elevation(x-3,z),elevation(x,z+3)-elevation(x,z-3))/6>1.05)return false;
      const col=Math.floor(x/32),row=Math.floor(z/32);
      for(let i=col-1;i<=col+1;i++)for(let j=row-1;j<=row+1;j++)for(const tree of treeCells.get(i*1024+j)||[]){
        if(Math.hypot(x-tree.x,z-tree.z)<Math.max(5.6,tree.width*.71))return false;
      }
      return true;
    },tree=>{
      tree.photoTint=scene.userData.geodata?.spectral?.sample(tree.x,tree.z)?.tint;
      trees.push(tree);const key=Math.floor(tree.x/32)*1024+Math.floor(tree.z/32);
      if(!treeCells.has(key))treeCells.set(key,[]);treeCells.get(key).push(tree);return true;
    },elevation);
  }
  const hut=window.makeFrundenHut?.(THREE,scene,texture,skyMap,sun,clock,elevation);
  function clearance(x,z) {
    const terrainHeight=height(x,z);
    let surface=lakeLanding.clearance(x,z,hut?hut.clearance(x,z,terrainHeight):terrainHeight);
    const col=Math.floor(x/32),row=Math.floor(z/32);
    for(let i=col-1;i<=col+1;i++)for(let j=row-1;j<=row+1;j++){
      const batch=treeCells.get(i*1024+j);
      if(!batch)continue;
      for(const t of batch){
        const r=Math.hypot(x-t.x,z-t.z)/(t.width*.50);
        if(r<1)surface=Math.max(surface,t.y+t.height*(1-.73*r*r));
      }
    }
    return surface;
  }
  const spawn={x:927,z:240,y:elevation(927,240)+96,yaw:1.80};
  const launches={
    lake:spawn,
    shore:{x:-647,y:8.5,z:465,yaw:-1.78},
    falls:{x:790,y:elevation(790,900)+54,z:900,yaw:-.10},
    forest:{x:-1280,y:clearance(-1280,420)+43,z:420,yaw:-1.61}
  };
  let landformMesh=null,strandMesh=null,glacierMesh=null;
  for(const [survey,materials] of groundMaterials){
    if(!materials.size)continue;
    const reference=materials.values().next().value;
    const mesh=survey.add(THREE,scene,reference,nativeElevation,texture,
      survey===landmarkTerrain?{box:[425,540,650,860],shape:joinDelta,base:seamGround,bends:seamBends}:null);
    for(const source of materials)survey.maskOriginal(source);
    if(survey===strandSurvey)strandMesh=mesh;else if(survey===forefield)glacierMesh=mesh;else landformMesh=mesh;
  }
  const rockSurface=(x,z)=>{
    // The photographed hut terrace and the mapped meltpools are individually resolved.
    // Omit random talus examples there and on the exposed ice tongue.
    if((x>1244&&x<1320&&z>1880&&z<1960)||(x>1268&&x<1452&&z>1986&&z<2042)||
       (x>1315&&x<1675&&z>2195&&z<2370))return NaN;
    return lakeLanding.managed(x,z)?NaN:height(x,z);
  };
  lakeLanding.shadeGround();
  return {lakeLanding,blockVegetationAt:lakeLanding.managed,landformMesh,strandMesh,strandSurvey,glacierMesh,frundenHut:hut,rockSurface,
    treeGrid:{cells:treeCells,size:32,cell:(x,z)=>Math.floor(x/32)*1024+Math.floor(z/32)},
    waterfalls,height,elevation,clearance,spawn,launches,trees,skyTexture:skyMap,skyTurn:.189-.5-Math.atan2(sun.z,sun.x)/(2*Math.PI),sunMask:visibility,sunDirection:sun,waterLevel:0,lakeLevel:0,lakePolygon:shore,altitudeOffset:survey.heightOffset,
    bounds:{minX:-3700,maxX:3700,minZ:-3700,maxZ:3700},
    landmarks:[...lakeLanding.landmarks,{name:'Western gravel beach',x:-647,z:466},{name:'Lakeshore meadow',x:-688,z:497,discoveryRadius:42},{name:'Oeschinensee',x:30,z:260},{name:'Fründen Falls',x:472,z:922},
      {name:'Eastwall Cascade',x:947,z:641,approach:[985,700,841,539,24,0,18]},{name:'Fründenschnuer',x:978,z:264},{name:'Fründenhütte',x:1284,z:1918,approach:[1340,1876,1284,1918,69,0,12]},
      {name:'Fründen glacier tarns',x:1435,z:2028,approach:[1311,1929,1435,2028,28,0,16]},{name:'Blüemlisalp Ridge',x:3135,z:-380}],
    update(dt,time,player){clock.value=time;lakeLanding.update(time,player);lake.material.uniforms.time.value=time*.52;}
  };
};
