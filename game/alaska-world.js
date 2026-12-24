/* Three.js Water, MIT License, copyright three.js authors. */
window.makeAlaska=function makeAlaska(THREE,scene){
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
		const domain=window.makeLakeReflectionDomain(THREE,geometry,textureWidth,textureHeight);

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
          float reflectance=.033+.967*pow(1.-theta,3.65);
          vec3 halfVector=normalize(eyeDirection+sunDirection);
          float cosHalf=max(dot(halfVector,surfaceNormal),.001);
          float rough=.057+.023*wind;
          float variance=rough*rough;
          float microfacets=variance/(3.14159*pow(max(.0001,1.+(variance-1.)*cosHalf*cosHalf),2.));
          float sunSpecular=.00095*microfacets/(.16+theta);
          float windPatch=smoothstep(.38,.96,wind);
          vec3 scattered=waterColor*(.64+.26*theta+.13*wind+.43*dot(slope,normalize(sunDirection.xz)));
          scattered+=vec3(.010,.018,.023)*windPatch;
          // Fine mineral particles raise diffuse backscatter below the calving
          // front. The plume follows the mapped southwest lake margin and
          // disperses across the basin beneath the independent sky reflection.
          vec2 fromIce=surface-vec2(-76.,-1010.);
          float along=dot(fromIce,vec2(-.47,.883));
          float width=150.+.32*max(0.,along);
          float crossStream=dot(fromIce,vec2(.883,.47));
          float eddy=52.*sin(along*.006+1.8*swell.x)+21.*sin(along*.014);
          float plumeOffset=(crossStream-eddy)/width;
          float flour=exp(-plumeOffset*plumeOffset)
              *exp(-max(0.,along)/1090.)*smoothstep(-210.,-15.,along);
          vec3 silty=vec3(.117,.147,.142)*(.79+.24*theta+.10*wind);
          scattered=mix(scattered,silty,.84*flour);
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
			domain.fit(scene,scope,mirrorCamera,cameraWorldPosition.y-mirrorWorldPosition.y,distortionScale);
			try {
				renderer.render(scene,mirrorCamera);
			} finally {
				domain.restore();
			}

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


  const survey=window.ALASKA_SURVEY;
  const unpack=s=>new Int16Array(Uint8Array.from(atob(s),c=>c.charCodeAt(0)).buffer);
  const near=unpack(survey.inner), far=unpack(survey.outer);
  const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
  function sample(grid,n,half,x,z){
    const u=clamp((x+half)*(n-1)/(2*half),0,n-1),v=clamp((z+half)*(n-1)/(2*half),0,n-1);
    const i=Math.min(n-2,Math.floor(u)),j=Math.min(n-2,Math.floor(v)),k=j*n+i;
    const a=u-i,b=v-j;
    if(a+b<1)return (grid[k]*(1-a-b)+grid[k+1]*a+grid[k+n]*b)/8;
    return (grid[k+n+1]*(a+b-1)+grid[k+n]*(1-a)+grid[k+1]*(1-b))/8;
  }
  // The ecological margin follows the mapped outline; calved ice on the
  // lake and the solid tongue have different optical and contact models.
  const continentalMargin=Uint8Array.from(atob(window.mendenhallIceMargin),c=>c.charCodeAt(0));
  function glacierDistance(x,z){
    if(x<=-1200||x>=2800||z<=-4800||z>=-400)return 0;
    return 4*continentalMargin[Math.round((z+4800)/20)*201+Math.round((x+1200)/20)];
  }
  function onGlacierMargin(x,z){const distance=glacierDistance(x,z);return distance>0&&distance<=68;}
  const undulations=Uint8Array.from(atob(survey.iceRelief),c=>c.charCodeAt(0));
  function iceRelief(x,z){
    if(x<=-1200||x>=2800||z<=-4800||z>=-400)return 0;
    const u=(x+1200)/5,v=(z+4800)/5,i=Math.floor(u),j=Math.floor(v),a=u-i,b=v-j,k=j*801+i;
    return ((1-b)*(undulations[k]*(1-a)+undulations[k+1]*a)+b*(undulations[k+801]*(1-a)+undulations[k+802]*a)-128)/7;
  }
  // Stereo-derived ArcticDEM surface residuals preserve measured fins, drainage cuts and ice furrows
  // while the contemporary shoreline and tree-free ground elevations continue to govern the valley floor.
  const relief=new Int8Array(Uint8Array.from(atob(survey.relief8),c=>c.charCodeAt(0)).buffer);
  function reliefHeight(x,z){
    if(Math.abs(x)>=7200||Math.abs(z)>=7200)return 0;
    const u=(x+7200)/8,v=(z+7200)/8,i=Math.floor(u),j=Math.floor(v),a=u-i,b=v-j,k=j*1801+i;
    if(a+b<1)return .5*(relief[k]*(1-a-b)+relief[k+1]*a+relief[k+1801]*b);
    return .5*(relief[k+1802]*(a+b-1)+relief[k+1801]*(1-a)+relief[k+1]*(1-b));
  }
  const crest=new Int8Array(Uint8Array.from(atob(survey.crest3),c=>c.charCodeAt(0)).buffer);
  function crestHeight(x,z){
    if(x<=-3600||x>=-1200||z<=-4200||z>=-1200)return 0;
    const u=(x+3600)/3,v=(z+4200)/3,i=Math.floor(u),j=Math.floor(v),a=u-i,b=v-j,k=j*801+i;
    return .125*((1-b)*((1-a)*crest[k]+a*crest[k+1])+b*((1-a)*crest[k+801]+a*crest[k+802]));
  }
  function surveyElevation(x,z){
    const d=Math.max(Math.abs(x),Math.abs(z));
    const outer=()=>sample(far,601,18000,x,z)+window.rangeRelief('alaska',x,z)*THREE.MathUtils.smoothstep(d,6900,7700);
    if(d>=4800)return outer()+reliefHeight(x,z);
    const local=sample(near,961,4800,x,z)+iceRelief(x,z)+crestHeight(x,z);
    return reliefHeight(x,z)+(d>4650?THREE.MathUtils.lerp(local,sample(far,601,18000,x,z),(d-4650)/150):local);
  }
  const sceneGeodata=scene.userData.geodata?.mendenhall;
  const landmarkTerrain=window.aerieRegionalLandforms?.get('alaska');
  const steepCreek=window.makeSteepCreekSurvey();
  const flow=landmarkTerrain?.watercourse||[[1080,895],[1000,870],[946,821],[890,765],[819,711],[754,732],[696,743],[660,734],[636,696],[602,670],[567,653],[539,643],[522,644],[507,656],[493,669],[474,680]];
  // A treetop or protruding DEM triangle in a narrow chute can put a dry
  // triangular wall through the water. Constrain only the incised channel to
  // a downhill bed; the surrounding ridge retains its original elevation.
  const channelBands=new Map();
  let downstream=surveyElevation(flow[0][0],flow[0][1]);
  for(let i=1;i<flow.length;i++){
    const [ax,az]=flow[i-1],[bx,bz]=flow[i],dx=bx-ax,dz=bz-az;
    const bottom=Math.max(-.35,Math.min(downstream,surveyElevation(bx,bz)));
    const reach={ax,az,dx,dz,inv:1/(dx*dx+dz*dz),top:downstream,bottom};
    for(let band=Math.floor((Math.min(ax,bx)-34)/64);band<=Math.floor((Math.max(ax,bx)+34)/64);band++){
      if(!channelBands.has(band))channelBands.set(band,[]);
      channelBands.get(band).push(reach);
    }
    downstream=bottom;
  }
  function channelAt(x,z){
    if(x<435||x>1120||z<605||z>933)return null;
    let nearest=34*34,hit=null;
    for(const reach of channelBands.get(Math.floor(x/64))||[]){
      const u=clamp(((x-reach.ax)*reach.dx+(z-reach.az)*reach.dz)*reach.inv,0,1);
      const distance2=(x-reach.ax-u*reach.dx)**2+(z-reach.az-u*reach.dz)**2;
      if(distance2<nearest){nearest=distance2;hit={distance:Math.sqrt(distance2),bed:reach.top+(reach.bottom-reach.top)*u};}
    }
    return hit;
  }
  // Smooth the wet face of the 10 m survey where its triangles meet the
  // 18 cm water plane. The dry bank, roots and usable rock shelves keep their
  // original heights. The rendered surface and contact use the same function.
  function shallowCove(x,z,y){
    if(x<=0||x>=300||z<=1500||z>=1800||y<=-2.22||y>=1.12)return y;
    const smooth=THREE.MathUtils.smoothstep;
    const mask=smooth(x,0,15)*smooth(300-x,0,15)*smooth(z,1500,1515)*smooth(1800-z,0,15)
      *smooth(y,-2.22,-1.58)*(1-smooth(y,.52,1.12));
    const smoothed=(4*y+2*(surveyElevation(x-4,z)+surveyElevation(x+4,z)+surveyElevation(x,z-4)+surveyElevation(x,z+4))
      +surveyElevation(x-4,z-4)+surveyElevation(x+4,z-4)+surveyElevation(x-4,z+4)+surveyElevation(x+4,z+4))/16;
    const bar=.105*Math.sin(.46*x+.31*z)+.049*Math.cos(.68*z-.29*x);
    return y+mask*(smoothed-y+bar);
  }
  const landmarkGroundMaterials=new Set();
  function elevation(x,z){
    const previous=nativeElevation(x,z);
    const base=scene.userData.flightGround?.height(x,z,previous)??previous;
    const stock=steepCreek.height(x,z,landmarkTerrain?landmarkTerrain.height(x,z,base):base);
    return sceneGeodata?.terrain?.(x,z,stock)??stock;
  }
  function nativeElevation(x,z){
    const y=surveyElevation(x,z),p=channelAt(x,z);
    if(!p){const bank=shallowCove(x,z,y);return window.mendenhallCoveGround?.(x,z,bank)??bank;}
    const blend=THREE.MathUtils.smoothstep(p.distance,8,34);
    return THREE.MathUtils.lerp(p.bed+Math.max(0,p.distance-5)*.24,y,blend);
  }
  const height=(x,z)=>Math.max(0,elevation(x,z));
  // The ridge-lift model uses slopes across 36–48 m. Preserve its broad
  // landform near the lake independently of centimetre-scale bank and water
  // stage reconstruction. Landing and collision still follow the solid mesh.
  function windTerrainHeight(x,z){
    if(x<=-170||x>=332||z<=1426||z>=1733)return height(x,z);
    return Math.max(0,shallowCove(x,z,surveyElevation(x,z)));
  }
  const loader=new THREE.TextureLoader();
  function map(file,wrap=false){const t=loader.load(file);t.anisotropy=12;if(wrap)t.wrapS=t.wrapT=THREE.RepeatWrapping;return t;}
  const sun=new THREE.Vector3(-.67,.32,-.74).normalize();
  scene.fog=new THREE.FogExp2(0xc8c3c0,.000037);
  const key=new THREE.DirectionalLight(0xffd6a1,2.64);key.position.copy(sun).multiplyScalar(2000);
  scene.add(new THREE.HemisphereLight(0xceebff,0x636b72,1.34),key);
  const skyMap=map('alaska-evening.jpg');skyMap.wrapS=THREE.RepeatWrapping;
  // The longitude wraps across the western ridge. A mip estimate from
  // that jump samples the whole panorama along a dotted line in turns.
  skyMap.minFilter=THREE.LinearFilter;skyMap.generateMipmaps=false;skyMap.anisotropy=1;
  const sky=new THREE.Mesh(new THREE.SphereGeometry(1,32,16),new THREE.ShaderMaterial({side:THREE.BackSide,depthWrite:false,
    uniforms:{map:{value:skyMap}},vertexShader:`varying vec3 ray;void main(){ray=position;vec4 p=projectionMatrix*vec4(mat3(viewMatrix)*position,1.);gl_Position=p.xyww;}`,
    fragmentShader:`varying vec3 ray;uniform sampler2D map;void main(){
      vec3 d=normalize(ray);
      vec2 uv=vec2(.5+atan(d.z,d.x)*.15915494,.5+asin(d.y)*.31830989);
      gl_FragColor=vec4(texture2D(map,uv).rgb,1.);
      gl_FragColor.rgb=mix(gl_FragColor.rgb,vec3(.98,.79,.64),.06*exp(-abs(d.y)*6.));
    }`}));
  sky.frustumCulled=false;sky.renderOrder=-1000;scene.add(sky);
  const outerPhoto=map('alaska-horizon.jpg');
  const snow=map('alaska-snow.jpg',true),earth=map('alpine-tundra.webp',true);
  const glacierFace=map('alaska-terminus-face.webp',true), mountain=map('alaska-mountain.jpg',true);
  glacierFace.wrapS=glacierFace.wrapT=mountain.wrapS=mountain.wrapT=THREE.MirroredRepeatWrapping;
  const terrainLight=map('alaska-sun.webp'),iceDetail=map('alaska-ice-relief.webp'),blueIce=map('alaska-blue-ice.webp',true);
  blueIce.wrapS=blueIce.wrapT=THREE.MirroredRepeatWrapping;
  const ridgeRock=map('cliff-strata.jpg',true), ridgeNormal=map('cliff-strata-normal.jpg',true);
  const alpineRelief=map('alaska-alpine-relief.webp');
  const shoreAtlas=map('mendenhall-shore.webp');
  const bankDepositMap=map('mendenhall-foreland.webp');
  const fieldGround=map('field-ground-scans.webp');
  // Ice and snow optics shared by the glacier, its calving front, seracs and bergs.
  const mendIceGLSL=`
    float mendHash(vec2 c){vec3 q=fract(vec3(c.xyx)*.1031);q+=dot(q,q.yzx+33.33);return fract((q.x+q.y)*q.z);}
    float mendNoise(vec2 c){vec2 i=floor(c),f=fract(c);f=f*f*(3.-2.*f);
      return mix(mix(mendHash(i),mendHash(i+vec2(1.,0.)),f.x),mix(mendHash(i+vec2(0.,1.)),mendHash(i+1.),f.x),f.y);}
    // Value noise with its gradient, so one lookup both tints and tilts a surface.
    vec3 mendNoiseD(vec2 x){vec2 i=floor(x),f=x-i,u=f*f*(3.-2.*f),du=6.*f*(1.-f);
      float a=mendHash(i),b=mendHash(i+vec2(1.,0.)),c=mendHash(i+vec2(0.,1.)),e=mendHash(i+1.),k=a-b-c+e;
      return vec3(a+(b-a)*u.x+(c-a)*u.y+k*u.x*u.y,du*(vec2(b-a,c-a)+k*u.yx));}
    // Linear radiance under the low evening sun and a broad blue sky. Ice and
    // snow pass light under the surface, so the terminator is soft.
    vec3 mendLit(vec3 albedo,vec3 n,vec3 sun,float beam,float sky){
      float direct=max(0.,dot(n,sun)+.14)/1.14;
      vec3 sunE=vec3(1.95,1.52,1.08)*beam*direct;
      // Ice and snow gather light from the whole sky and from each other, so they
      // stay pale in shade. Brighter toward the low sun, which models relief.
      vec3 skyE=vec3(.72,.77,.87)*(.58+.42*n.y)*sky*(1.+.30*dot(n.xz,sun.xz));
      return albedo*(sunE+skyE+vec3(.096,.102,.112));
    }
    // A broken ice face: photographed Mendenhall fins, upright joints that open
    // into blue, debris bands and a wet, undercut foot. run is metres along the
    // face, px is metres to a pixel.
    // face: metres along and up the wall in texture space. foot: metres above the lake.
    // The relight and film curve add blue to shade and take light from it, so
    // shaded ice leaves this shader a little warm and comes out grey blue.
    vec3 mendShade(vec3 c,vec3 n,vec3 sun,float beam){
      return c*mix(vec3(1.62,1.33,1.06),vec3(1.),smoothstep(-.05,.45,dot(n,sun))*beam);
    }
    vec3 mendGrey(vec3 c){
      float mild=1.-smoothstep(1.34,1.90,c.b/max(.02,c.r));
      c.b=mix(c.b,min(c.b,c.r*.96),mild);
      c.g=mix(c.g,min(c.g,(c.r+c.b)*.515),mild);
      return c;
    }
    float mendSlot(float run,float up,float spacing,float px,float width){
      run+=(mendNoise(vec2(run/13.,up/8.))-.5)*spacing*1.5+(mendNoise(vec2(run/3.1,up/2.4))-.5)*spacing*.35;
      float id=floor(run/spacing),off=abs(fract(run/spacing)-.5-(mendHash(vec2(id,4.4))-.5)*.7)*spacing;
      float open=smoothstep(.42,.66,mendNoise(vec2(up/9.+id*7.3,id*1.9)))*step(.3,mendHash(vec2(id,6.1)));
      float half_=width*(.4+2.2*mendHash(vec2(id,1.3)))*(.5+mendNoise(vec2(up/2.2,id)));
      return clamp((half_-off)/max(px,.06)+.5,0.,1.)*min(1.,2.*half_/max(px,.06))*open;
    }
    vec3 mendCliff(sampler2D photo,vec2 spot,float foot,float blue,vec3 nrm,vec3 V,vec3 sun,float beam,float px){
      float run=spot.x;vec2 at=spot;
      vec2 along=normalize(vec2(-nrm.z,nrm.x)+vec2(.00001));
      float warp=mendNoise(vec2(run/23.,at.y/17.))-.5;
      vec3 shot=texture2D(photo,vec2((run+9.*warp)/52.,(at.y+5.*warp)/21.)).rgb;
      float lum=dot(shot,vec3(.3,.57,.13));
      float lean=(mendNoise(vec2(run/19.,at.y/9.))-.5)*11.+(mendNoise(vec2(run/5.,at.y/3.6))-.5)*2.6;
      vec3 fin=mendNoiseD(vec2((run+lean)/7.7,at.y/23.));
      vec3 rib=mendNoiseD(vec2((run+lean*.6+4.*warp)/2.9,at.y/6.));
      float finFade=1.-smoothstep(1.5,5.,px),ribFade=1.-smoothstep(.5,1.6,px);
      // Ragged slots between the fins: uneven spacing, leaning, forking, and each
      // open over only part of the wall. Filtered to a faint streak far off.
      float joint=mendSlot(run+9.*warp,at.y,8.3,px,.30)*.9;
      joint=max(joint,mendSlot(run*.93+at.y*.42+31.,at.y,4.7,px,.16)*.55*ribFade);
      // Blue shows only where a slab has lately broken away.
      float fresh=smoothstep(.70-blue*.24,.84-blue*.22,mendNoise(vec2(run/21.+3.,(at.y+6.*warp)/12.)));
      float dirt=smoothstep(.54,.72,mendNoise(vec2(run/37.,(at.y+run*.11)/4.3))*.75+.25*(1.-lum));
      float grit=mendNoise(vec2(run/.45,at.y/.6));grit=mix(grit,.5,smoothstep(.12,.5,px));
      vec3 albedo=mix(vec3(.68,.82,.94),vec3(.58,.78,.94),blue)*clamp(.50+1.00*lum,.80,1.18);
      albedo=mix(albedo,vec3(.22,.50,.74),fresh*.78);
      albedo=mix(albedo,vec3(.20,.175,.145)*(.6+.8*grit),dirt*.50*(1.-fresh*.7));
      albedo*=1.+.20*(grit-.5);
      vec2 tilt=along*(fin.y/7.7*2.3*finFade+rib.y/2.9*.45*ribFade);
      vec3 n=normalize(vec3(nrm.x-tilt.x,nrm.y*.8-rib.z/13.*1.4*ribFade,nrm.z-tilt.y));
      vec3 c=mendLit(albedo,n,sun,beam,.55+.45*smoothstep(.15,.85,fin.x));
      // A glacier front is pale even in shade: it passes light on from all sides.
      c*=mix(2.20,1.20,smoothstep(-.05,.45,dot(n,sun))*beam);
      // Light filters through the walls of a slot and leaves it deep blue, and so
      // do the hollows that calving undercuts.
      c=mix(c,vec3(.040,.200,.400)+vec3(.030,.060,.070)*beam,joint*.86);
      float ledge=(at.y+3.*warp+1.6*mendNoise(vec2(run/4.,at.y/9.)))/6.3;
      float under=smoothstep(.62,.80,fract(ledge))*(1.-smoothstep(.96,1.,fract(ledge)))
                  *smoothstep(.45,.62,mendNoise(vec2(run/17.+floor(ledge)*5.7,floor(ledge))));
      c=mix(c,vec3(.075,.290,.500),under*(1.-smoothstep(1.,3.,px))*.80);
      c+=vec3(.012,.030,.048)*(fresh+.35)*pow(max(0.,dot(-V,sun)),2.);
      c+=vec3(.95,.82,.64)*pow(max(0.,dot(n,normalize(V+sun))),46.)*.34*beam*(1.-dirt);
      // The lake melts a dark, glassy notch along the foot.
      float wet=1.-smoothstep(2.4,3.4,foot+1.3*warp);
      return mix(c,c*vec3(.07,.19,.27)+vec3(.002,.014,.023),wet*.90);
    }
    // The ground shader's aerial perspective, so added ice sits at the same depth.
    vec3 mendHaze(vec3 shown,vec3 at,vec3 V,vec3 sun){
      float d=distance(cameraPosition,at),air=exp(-max(0.,cameraPosition.y+at.y)/1250.);
      float facing=pow(max(0.,dot(-V,sun)),3.);
      // habitat.js finds the ground shader's own haze line by name, so this one differs.
      float veil=1.-exp(-d*(.000025+.000054*air)*(1.+.45*facing));
      // Blue ice keeps its blue; only the violet cast of the sky fill is held back.
      shown.b=min(shown.b,shown.g*1.16);
      return mix(shown,mix(vec3(.64,.70,.77),vec3(.88,.79,.71),facing),veil);
    }
  `;
  // Down-glacier line of the Mendenhall tongue, traced along the medial moraine
  // in the survey photograph. Crevasses, dirt and streams follow it.
  const mendFlowGLSL=`
    const vec2 mendAxis[13]=vec2[13](vec2(962.,-5200.),vec2(1233.,-4750.),vec2(1458.,-4165.),vec2(1503.,-3715.),
      vec2(1368.,-3310.),vec2(962.,-3084.),vec2(467.,-2882.),vec2(354.,-2590.),vec2(467.,-2275.),vec2(602.,-1914.),
      vec2(580.,-1600.),vec2(377.,-1285.),vec2(60.,-880.));
    // x metres down the glacier, y metres from the centre line, zw flow direction.
    vec4 mendFlow(vec2 x){
      float total=0.,along=0.,reach=0.,best=1.e12,side=0.;vec2 dir=vec2(0.);
      for(int i=0;i<12;i++){
        vec2 a=mendAxis[i],e=mendAxis[i+1]-a;float len=length(e);vec2 t=e/len;
        float h=clamp(dot(x-a,t),0.,len);vec2 q=x-a-t*h;float dd=dot(q,q);
        float w=1./(1.+dd/6400.);w*=w*w;
        total+=w;along+=w*(reach+h);dir+=w*t;
        if(dd<best){best=dd;side=dot(q,vec2(-t.y,t.x));}
        reach+=len;
      }
      return vec4(along/total,sqrt(best)*(side<0.?-1.:1.),normalize(dir));
    }
    // Lens-shaped slits spaced across q and running along u, in metres.
    // Returns the offset from the nearest slit's middle and its half width.
    vec2 mendSlit(float q,float u,float spacing,float run,float open,float width){
      // The strong wander folds some slits back on themselves, which forks them.
      float field=mendNoise(vec2(q/67.,u/89.)+spacing);
      q+=(mendNoise(vec2(u/37.,q/43.))-.5)*spacing*1.55+(mendNoise(vec2(u/11.,q/17.))-.5)*spacing*.55
        +(mendNoise(vec2(u/3.3,q/6.1))-.5)*spacing*.13;
      float i=floor(q/spacing),off=(fract(q/spacing)-.5)*spacing+(mendHash(vec2(i,9.1))-.5)*spacing*.62;
      float part=.68*mendNoise(vec2(u/(run*.62)+i*13.7,i*5.3))+.32*mendNoise(vec2(u/(run*.21)+i*7.1,i*2.9));
      // Crevasses open in fields, with sound ice between them.
      float gape=smoothstep(1.-open,1.-open+.20,part)*smoothstep(.30,.62,field);
      float big=mendHash(vec2(i,2.2));
      return vec2(off,width*(.20+2.3*big*big)*gape*(.55+.9*mendNoise(vec2(u/6.,i))));
    }
    // Standing ice broken into blocks, as a depth below the surveyed surface:
    // 0 on a crest, 1 on the floor of a cleft. q.x counts blocks down the
    // glacier and q.y across it.
    // join closes the gaps across the flow, leaving long ridges.
    float mendBroken(vec2 q,float join){
      q.y+=1.7*mendHash(vec2(floor(q.x),4.1));
      vec2 i=floor(q),f=q-i;
      float h=mendHash(i+7.3),k=mendHash(i+2.2);
      float top=smoothstep(.02,.30,min(f.x,1.-f.x))*mix(smoothstep(.02,.17,min(f.y,1.-f.y)),1.,join)*(.35+.75*h);
      top*=1.-.55*abs(f.x-.3-.4*k)-.25*abs(f.y-h);
      return 1.-clamp(top*1.2,0.,1.);
    }
    float mendStripe(float off,float half_,float soft){return 1.-smoothstep(half_,half_+soft,abs(off));}
    // The tongue's own surface, laid out in metres down (s) and across (c) the
    // flow. wAcross and wDown are the metres a pixel covers each way: the eye
    // looks up the glacier, so only lines that run with the flow stay sharp.
    void mendTongue(vec3 at,vec3 V,vec3 nrm,vec3 sun,float s,float c,vec2 T,float wAcross,float wDown,
                    float photoLum,float softLum,float cover,
                    out vec3 alb,out vec2 grad,out float debris,out float dust,out float bare,out float sunCut,out float skyCut){
      vec2 N=vec2(-T.y,T.x);
      float wander=18.*(mendNoise(vec2(s/170.,2.3))-.5)+6.*(mendNoise(vec2(s/19.,5.1))-.5)*(1.-smoothstep(7.,16.,wDown));
      float cw=c+wander;
      // Foliation: clean and dirty layers drawn far down the ice.
      float f1=mendNoise(vec2((cw+30.*mendNoise(vec2(s/310.,c/140.)))/47.,s/700.));
      float f2=mix(.5,mendNoise(vec2((cw+9.*mendNoise(vec2(s/90.,c/70.)))/13.5,s/260.)),1.-smoothstep(5.,11.,wAcross));
      float f3=mix(.5,mendNoise(vec2((cw+3.*mendNoise(vec2(s/30.,c/25.)))/4.3,s/95.)),1.-smoothstep(1.6,3.8,wAcross));
      float clean=smoothstep(.40,.64,f1*.46+f2*.34+f3*.20+(softLum-.62)*.30);
      alb=mix(vec3(.385,.480,.575),vec3(.700,.735,.765),clean);
      dust=clamp(smoothstep(.50,.72,mendNoise(vec2(cw/29.+7.,s/520.))*.65+f2*.35)*.85+smoothstep(440.,780.,abs(c))*.40,0.,1.);
      alb=mix(alb,vec3(.400,.362,.308),dust*.62);
      float dirtLine=smoothstep(.62,.80,mix(.5,mendNoise(vec2((cw+4.*mendNoise(at.xz/13.))/7.5,s/170.)),1.-smoothstep(2.6,6.,wAcross)))
                    *smoothstep(.38,.62,mendNoise(vec2(c/90.,s/260.)+9.));
      alb=mix(alb,vec3(.175,.160,.140),dirtLine*.75);
      // Medial moraines: rubble in long stripes that run to the front.
      float soft=wAcross*1.2+2.;
      float medial=max(mendStripe(cw,12.,soft),max(.75*mendStripe(cw-37.,2.5,soft),.7*mendStripe(cw+33.,1.5,soft)));
      medial=max(medial,max(mendStripe(cw+118.,6.,soft),max(.8*mendStripe(cw-104.,3.,soft),.9*mendStripe(cw+212.,13.,soft))));
      medial=max(medial,max(mendStripe(cw-245.,8.,soft),max(.8*mendStripe(cw-312.,2.5,soft),.9*mendStripe(cw-398.,14.,soft))));
      medial=max(medial,max(.7*mendStripe(cw-180.,2.,soft),.8*mendStripe(cw-468.,5.,soft)));
      medial*=.55+.45*smoothstep(.30,.60,mendNoise(vec2(s/61.,cw/17.)));
      debris=max(smoothstep(.53,.43,photoLum+.11*(mendNoise(at.xz/7.)-.5)),medial*(.72+.28*mendNoise(at.xz/9.)));
      vec3 rubble=mix(vec3(.165,.150,.132),vec3(.300,.278,.245),f2)*(.75+.5*mix(.5,mendNoise(at.xz/3.7),1.-smoothstep(1.5,3.5,wAcross)));
      alb=mix(alb,rubble,debris*.90);
      float firn=smoothstep(430.,640.,at.y)*(1.-debris);
      alb=mix(alb,vec3(.80,.815,.84),firn*.85);
      // Melt channels wind down the ice with a pale lip on one bank.
      float gut=cw+13.*mendNoise(vec2(s/52.,c/60.))+4.*mendNoise(vec2(s/15.,c/21.))*(1.-smoothstep(4.,11.,wDown));
      float lane=floor(gut/58.),off=(fract(gut/58.)-.5-(mendHash(vec2(lane,3.3))-.5)*.6)*58.;
      float runs=smoothstep(.40,.58,mendNoise(vec2(lane*7.3,s/330.)))*(1.-debris)*(1.-firn)*min(1.,4./(wAcross+.5));
      float channel=clamp((1.6-abs(off))/wAcross+.5,0.,1.)*runs;
      alb=mix(alb,vec3(.130,.285,.405),channel*.80);
      alb=mix(alb,vec3(.780,.805,.820),clamp((1.7-abs(off-3.3))/wAcross+.5,0.,1.)*runs*.55);
      // Long crevasses, bowed down the glacier, in fields.
      float bow=(s+c*c/900.+22.*mendNoise(vec2(c/90.,s/150.))+6.*mendNoise(vec2(c/23.,s/60.)))/29.;
      float gap=abs(fract(bow)-.5)*29.;
      float fields=smoothstep(.40,.58,mendNoise(vec2(c/200.,s/240.)+5.))*smoothstep(2900.,3500.,s)*(1.-smoothstep(4750.,5100.,s))*(1.-firn);
      float crack=clamp((2.6*(.4+1.2*mendNoise(vec2(c/31.,floor(bow)*3.7)))-gap)/max(wDown,.3)+.5,0.,1.)*min(1.,6./wDown);
      crack=mix(crack,.16,smoothstep(12.,26.,wDown))*fields*(1.-.7*debris);
      alb=mix(alb,vec3(.140,.255,.355),crack*.85);
      // Long swells and gutters along the flow catch the low sun on one flank.
      vec3 sw=mendNoiseD(vec2(cw/23.,s/140.)),sw2=mendNoiseD(vec2(cw/8.5,s/55.)+4.);
      grad=N*(sw.y/23.*4.6*(1.-smoothstep(8.,18.,wAcross))+sw2.y/8.5*1.6*(1.-smoothstep(3.,7.,wAcross)))*(1.-.5*firn);
      sunCut=1.;skyCut=1.;bare=(1.-clean)*(1.-debris)*(1.-firn);
      // Seracs: low ridges up the glacier that grow into broken towers toward
      // the front. Marched along the eye's ray, so near crests hide far clefts.
      float grown=mix(.22,1.,smoothstep(4350.,5050.,s))*smoothstep(3000.,3800.,s);
      // Broken ground lies in fields drawn out along the flow, sound ice between.
      float field=smoothstep(.36,.60,mendNoise(vec2(c/85.,s/330.)+21.)*.7+mendNoise(vec2(c/33.,s/120.)+5.)*.3);
      float deep=9.*grown*mix(.10,1.,field)*(1.-.75*debris)*(1.-smoothstep(3.5,7.,wAcross))*(1.-firn)*cover;
      if(deep<.4)return;
      vec2 size=vec2(11.,17.);
      float join=mix(.92,.10,smoothstep(4500.,5000.,s)),bend=c/900.;
      vec2 start=vec2(s+c*c/1800.,c)/size+(vec2(mendNoise(at.xz/53.),mendNoise(at.xz/53.+7.))-.5)*vec2(3.2,1.6)
                 +(vec2(mendNoise(at.xz/17.),mendNoise(at.xz/17.+3.))-.5)*.7;
      float toEye=max(dot(V,nrm),.06);
      vec2 slide=-(V-nrm*dot(V,nrm)).xz/toEye;
      slide*=min(1.,5.5/max(length(slide),.001));
      vec2 perMetre=vec2(dot(slide,T)+bend*dot(slide,N),dot(slide,N))/size;
      float last=-deep*mendBroken(start,join),sunk=0.;
      if(last<-.01){
        sunk=deep;
        for(int i=1;i<=18;i++){
          float z=deep*float(i)/18.,under=z-deep*mendBroken(start+perMetre*z,join);
          if(under>=0.){sunk=z-deep/18.*under/max(under-last,.001);break;}
          last=under;
        }
      }
      vec2 hit=start+perMetre*sunk;
      float here=mendBroken(hit,join),e=.9+.3*min(wAcross,3.);
      vec2 fall=vec2(mendBroken(hit+vec2(e/size.x,0.),join)-here,mendBroken(hit+vec2(0.,e/size.y),join)-here)*deep/e;
      vec2 lean=(T+N*bend)*fall.x+N*fall.y;
      grad-=lean*min(1.,2.6/max(length(lean),.001));
      float rise=sun.y/max(.05,length(sun.xz));
      vec2 toward=normalize(sun.xz),sunStep=vec2(dot(toward,T)+bend*dot(toward,N),dot(toward,N))/size;
      for(int k=1;k<=4;k++){
        float m=float(k*k)+1.2,high=deep*here-rise*m;
        if(high<=0.)break;
        float roof=deep*mendBroken(hit+sunStep*m,join);
        sunCut=min(sunCut,1.-.82*smoothstep(0.,.9,high-roof));
      }
      float cleft=smoothstep(.40,.95,here)*smoothstep(.5,3.,deep);
      alb=mix(alb,vec3(.085,.255,.400),cleft*.80*(1.-debris));
      alb=mix(alb,vec3(.770,.795,.805),(1.-smoothstep(.0,.28,here))*.40*(1.-debris)*(1.-dust*.6));
      skyCut=1.-.38*cleft;
    }
  `;
  const ground=new THREE.ShaderMaterial({uniforms:{groundScan:{value:fieldGround},alpineRelief:{value:alpineRelief},ridgeRock:{value:ridgeRock},ridgeNormal:{value:ridgeNormal},lightMap:{value:terrainLight},iceDetail:{value:iceDetail},crevasseSurvey:{value:map('alaska-surveyed-crevasses.webp')},blueIce:{value:blueIce},face:{value:glacierFace},mountain:{value:mountain},localPhoto:{value:outerPhoto},photoRect:{value:new THREE.Vector4(-18000,-18000,36000,0)},outerPhoto:{value:outerPhoto},snow:{value:snow},earth:{value:earth},sun:{value:sun}},
    vertexShader:`varying vec3 p,n;void main(){p=position;n=normal;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
    fragmentShader:`${window.aerieFieldShader('alaska')}
    uniform sampler2D groundScan,alpineRelief,ridgeRock,ridgeNormal;uniform vec4 photoRect;varying vec3 p,n;uniform sampler2D lightMap,iceDetail,crevasseSurvey,blueIce,face,mountain,localPhoto,outerPhoto,snow,earth;uniform vec3 sun;

#ifdef MENDENHALL_BANK
    ${window.mendenhallSedimentGLSL}
    // A real shoreline mask limits each surface to the visitor-side coves.
    // Only this ice-free tile reuses the glacier face sampler for the bank.
    vec3 bankPhoto(vec2 meterUV,vec2 tile){
      return texture2D(face,(tile+(vec2(.008)+.984*fract(meterUV)))*.5).rgb;
    }
    vec3 visitorShore(vec3 color,vec3 pos,vec3 normal,float range){
      vec2 uv=(pos.xz-vec2(-64.,1330.))/640.;
      if(range>700.)return color;
      bool atlasCoverage=all(greaterThanEqual(uv,vec2(0.)))&&all(lessThanEqual(uv,vec2(1.)));
      vec4 layers=atlasCoverage?texture2D(face,vec2(.5+.5*uv.x,.5*(1.-uv.y))):vec4(0.,0.,0.,1.);
      // Hydro-flattened pixels in the older ortho once overlaid the actual
      // low foreland. Give measured dry stone and gravel their local colours.
      vec2 q=min(pos.xz-vec2(-170.,1426.),vec2(332.,1733.)-pos.xz);
      float mapped=smoothstep(1.,22.,min(q.x,q.y));
      float point=1.-smoothstep(.70,1.12,length((pos.xz-vec2(23.,1557.))/vec2(113.,105.)));
      float gravel=mapped*(1.-smoothstep(1.2,3.6,pos.y))*.73;
      float boss=mapped*point*(1.-smoothstep(4.9,8.1,pos.y));
      layers.r=max(layers.r,boss*(.41+.31*(1.-normal.y)));
      layers.g=max(layers.g,gravel*(.58+.22*normal.y));
      layers.b=max(layers.b,mapped*(1.-smoothstep(.20,1.15,pos.y))*.68);
      float weight=max(layers.r,layers.g);
      if(weight<.002&&layers.a>.995)return color;
      // Two rotations sample actual fractures and rounded cobbles on different
      // bearings; mask boundaries are independent of the repeating recordings.
      mat2 dip=mat2(.827,.562,-.562,.827);
      vec2 groundUV=dip*pos.xz;
      float drift=.5+.28*sin(pos.x*.113-pos.z*.057)+.19*sin(pos.z*.196+pos.x*.041);
      vec3 bed=mix(bankPhoto(groundUV*.264+vec2(.27,.33),vec2(0.,1.)),
                   bankPhoto(groundUV*vec2(.125,.196)+vec2(1.3,-.3),vec2(0.,1.)),.26+.27*drift);
      vec3 cobbles=mendenhallDeposit(blueIce,pos.xz,pos.y,sun);
      // Preserve the survey's broad terrain colour and contact shading. Wet
      // fines darken only at the surveyed waterline, leaving dry gravel pale.
      float broad=clamp(.82+.51*dot(color,vec3(.24,.6,.16)),.80,1.10);
      float fade=1.-smoothstep(320.,700.,range);
      color=mix(color,bed*broad,clamp(layers.r*1.67,0.,.91)*fade);
      color=mix(color,cobbles*broad,clamp(layers.g*1.72,0.,.93)*fade);
      color*=1.-.24*layers.b*fade;
      return color*mix(1.,layers.a,fade);
    }
#endif

    ${mendIceGLSL}
    ${mendFlowGLSL}
    // Conifer crowns seen from the air: ragged cones of unequal size, one to a
    // cell, lit from the sun's side, with dark gaps between. About 1 on average.
    float mendCrowns(vec2 at,vec2 sunXZ){
      vec2 w=at+(vec2(mendNoise(at*2.7),mendNoise(at*2.7+7.3))-.5)*.34;
      vec2 cell0=floor(w-.5),f=w-cell0;
      float nearest=9.;vec2 away=vec2(0.);
      for(int j=0;j<2;j++)for(int i=0;i<2;i++){
        vec2 cell=cell0+vec2(i,j);
        vec2 q=f-vec2(i,j)-.5-(vec2(mendHash(cell),mendHash(cell+17.3))-.5)*.9;
        float r=dot(q,q)/(.10+.72*mendHash(cell+41.7));
        if(r<nearest){nearest=r;away=q;}
      }
      float side=clamp(dot(away,sunXZ)/max(.05,length(away))*.9,-1.,1.);
      float lit=1.04+.46*side*clamp(nearest*2.5,0.,1.)+.22*clamp(1.-nearest*6.,0.,1.);
      return mix(.56,lit,1.-smoothstep(.02,1.05,nearest))*(.80+.40*mendNoise(at*3.9));
    }
    // Spruce seen from across the valley: dark spires with one flank lit. at is in
    // crown widths along the slope and tree heights up it, soft one pixel.
    // Gives cover and how much of it faces the sun.
    vec2 mendSpires(vec2 at,float share,float soft){
      float cover=0.,lit=0.;
      for(int j=0;j<2;j++){
        float row=floor(at.y)-float(j),x=at.x+mendHash(vec2(row,7.7));
        vec2 key=vec2(floor(x),row);
        if(mendHash(key+5.1)>share)continue;
        float up=(at.y-row-.35*mendHash(key+2.9))/(.70+.75*mendHash(key+11.3));
        if(up<0.||up>1.)continue;
        float half_=.47*(1.-up)*(.70+.6*mendHash(key+23.))*(1.+.45*(fract(up*5.)-.5));
        float off=fract(x)-.5-(mendHash(key+31.)-.5)*.30;
        float in_=clamp((half_-abs(off))/soft+.5,0.,1.)*min(1.,2.4*half_/soft+.25);
        if(in_>cover){cover=in_;lit=clamp(.5+off/soft,0.,1.);}
      }
      return vec2(cover,lit);
    }
    // One angular stone to a cell, some cells empty. at and px are in cells.
    // Gives cover, light on the stone, its shadow on the silt and its tone.
    vec4 mendStone(vec2 at,vec2 toSun,float share,float px){
      vec2 cell=floor(at),q=fract(at)-.5;
      q-=(vec2(mendHash(cell),mendHash(cell+17.3))-.5)*.34;
      q+=(mendNoise(at*3.7)-.5)*.11;
      float size=mendHash(cell+5.3),r=.11+.23*size*size,turn=mendHash(cell+2.1)*3.1416;
      vec2 e=vec2(cos(turn),sin(turn)),o=vec2(dot(q,e),dot(q,vec2(-e.y,e.x))*(1.+.5*mendHash(cell+44.)));
      float len=mix(length(o),(abs(o.x)+abs(o.y))*.80,.65);
      float soft=clamp(px*.6,.012,.22),has=step(mendHash(cell+9.7),share);
      float body=(1.-smoothstep(r-soft,r+soft,len))*has;
      float cast_=(1.-smoothstep(r*.95-soft,r*.95+soft,length(q+toSun*r*.85)))*has*(1.-body);
      float light=1.+.50*clamp(dot(q,toSun)/r,-1.,1.)+.14*step(0.,o.y);
      return vec4(body,light,cast_,mendHash(cell+31.));
    }
    // Noise laid on a wall in metres, so that joints and gullies do not stretch.
    float mendWall(vec3 q,float side,vec2 size){
      return mix(mendNoise(vec2(q.x+.3*q.z,q.y)/size),mendNoise(vec2(q.z-.3*q.x,q.y)/size+17.),side);
    }
    // A few straight joints: planes at uneven spacing, each open along part of its length.
    float mendJoint(vec3 at,vec3 nrm,float spacing,float px){
      float u=(dot(at,nrm)+1.9*(mendNoise((at.xz+at.y*.7)/5.7)-.5))/spacing,id=floor(u+.5);
      float off=abs(u-id-(mendHash(vec2(id,3.7))-.5)*.62)*spacing;
      float along=dot(at,vec3(nrm.z,.35,-nrm.x));
      float open=smoothstep(.55,.70,mendNoise(vec2(along/12.,id*3.1)))*step(.35,mendHash(vec2(id,8.2)));
      return (1.-smoothstep(.07,.10+px*.9,off))*open*(1.-smoothstep(1.2,4.,px));
    }
    // Shrubs and young trees from the air, one to a cell. Each stands or not as a
    // whole, by the ground at its own root, so a thicket has a ragged, sharp edge
    // with stray bushes beyond it. at and px are in cells.
    // Gives cover, light on the crown, shadow beside it and hue.
    vec4 mendScrub(vec2 at,vec2 toSun,float fill,float size,float px){
      float fine=1.-smoothstep(.07,.28,px);
      vec2 w=at+(vec2(mendNoise(at*2.3),mendNoise(at*2.3+7.3))-.5)*.52
               +(vec2(mendNoise(at*7.1),mendNoise(at*7.1+3.9))-.5)*.20*fine;
      vec2 cell0=floor(w-.5);
      float cover=0.,shade=0.,light=1.,hue=.5,top=-1.,soft=clamp(px*.45,.02,.35);
      for(int j=0;j<2;j++)for(int i=0;i<2;i++){
        vec2 cell=cell0+vec2(i,j);
        float m=mendHash(cell+41.7);
        vec2 root=cell+.5+(vec2(mendHash(cell),mendHash(cell+17.3))-.5)*.86;
        float ground_=mendNoise(root/6.3)*.62+mendNoise(root/2.3+19.)*.38;
        if(ground_+(m-.5)*.24>.16+.70*fill)continue;
        float tall=mendHash(cell+5.9),r=size*(.24+.62*tall*sqrt(tall));
        vec2 q=w-root;
        float dist=length(q)/r;
        shade=max(shade,1.-smoothstep(.78,1.18,length(q+toSun*r*.9)/r));
        float in_=1.-smoothstep(1.-soft/r,1.+soft/r,dist),height=(1.-dist*dist)*r;
        if(in_>0.&&height>top){
          top=height;hue=m;
          light=.92+.44*clamp(dot(q/r,toSun),-1.,.9)+.18*(1.-dist)+.40*(m-.5);
        }
        cover=max(cover,in_);
      }
      // Leaf masses and the holes between them inside each crown.
      float clump=mix(.5,mendNoise(w*4.4),1.-smoothstep(.16,.42,px))*.62
                  +mix(.5,mendNoise(w*10.+4.),1.-smoothstep(.06,.17,px))*.38;
      light*=.40+1.20*clump;
      // Hard little gaps and lit sprays, so that a crown is leaves and not a cushion.
      float leafSee=1.-smoothstep(.07,.22,px);
      light*=mix(1.,.55,smoothstep(.60,.68,mendNoise(w*7.3+11.))*leafSee);
      light*=1.+.34*smoothstep(.64,.72,mendNoise(w*9.1+23.))*leafSee;
      return vec4(cover,light,shade,hue);
    }
    float mendThicket(vec2 q){return sin(q.x*.061+sin(q.y*.037)*1.8)*sin(q.y*.053+sin(q.x*.029)*1.6);}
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
    void main(){vec2 uv=vec2(p.x,-p.z)/9600.+.5;float q=max(abs(p.x),abs(p.z));
      vec2 uvLocal=(p.xz-photoRect.xy)/photoRect.z;
      uvLocal=(uvLocal+photoRect.w)/(1.+2.*photoRect.w);uvLocal.y=1.-uvLocal.y;
      vec3 base=mix(texture2D(localPhoto,uvLocal).rgb,texture2D(outerPhoto,vec2(p.x,-p.z)/36000.+.5).rgb,smoothstep(6900.,7180.,q));
      vec3 mendSurvey=base;
      vec3 nn=normalize(n);float d=distance(cameraPosition,p);
      vec2 iuv=vec2((p.x+1200.)/4000.,(-400.-p.z)/4400.);
      vec3 irr=texture2D(iceDetail,iuv).rgb;
      float sheet=irr.b*float(p.x>-1200.&&p.x<2800.&&p.z<-400.&&p.z>-4800.);
      float ice=sheet;float snowfield=smoothstep(.56,.8,max(base.b,base.r))*smoothstep(.39,.63,base.g);
      vec3 weights=pow(abs(nn),vec3(4.));weights/=max(.001,weights.x+weights.y+weights.z);
      float forest=smoothstep(.004,.05,base.g-base.r)*smoothstep(.012,.085,base.g-base.b);
      // The survey picture shows Sitka spruce and hemlock as a dark blue green,
      // which the green test above takes for bare rock. The exposure map marks
      // open rock, so vegetation is green, sheltered, ice free ground.
      float mendExposed=clamp((texture2D(alpineRelief,clamp(vec2(p.x,-p.z)/14400.+.5,0.,1.)).a-.24)/.76,0.,1.);
      float surveyLum=dot(mendSurvey,vec3(.26,.56,.18));
      float mendVeg=smoothstep(.002,.028,mendSurvey.g-mendSurvey.r)*smoothstep(-.048,-.004,mendSurvey.g-mendSurvey.b)
        *(1.-smoothstep(.12,.55,mendExposed))*(1.-smoothstep(.46,.62,surveyLum))
        *(1.-sheet)*smoothstep(.6,2.6,p.y)*(1.-smoothstep(820.,1100.,p.y));
      forest=max(forest,mendVeg);
      if(d<1900.) {
        vec3 stone=soilCapture(groundScan,p.zy*.088,4.).rgb*weights.x+soilCapture(groundScan,p.xz*.088,4.).rgb*weights.y+soilCapture(groundScan,p.xy*.088,4.).rgb*weights.z;
        vec3 substrate=mix(stone,texture2D(earth,p.xz*.14).rgb,forest);
        float fleck=dot(substrate,vec3(.30,.54,.16));base*=mix(.73+fleck*.68,1.,smoothstep(120.,1900.,d));
      }
      if(d<1400.) {
        vec3 ridgeTex=texture2D(mountain,p.zy/94.).rgb*weights.x+texture2D(mountain,p.xz/94.).rgb*weights.y+texture2D(mountain,p.xy/94.).rgb*weights.z;
        float rockiness=(1.-snowfield)*(1.-ice)*smoothstep(.23,.87,1.-nn.y+.36*(1.-forest));
        float slabs=smoothstep(.095,.45,1.-nn.y)*(1.-ice)*(1.-forest*.72)*(1.-snowfield)*(1.-smoothstep(180.,1150.,d));
        vec3 stratum=texture2D(mountain,vec2((p.x+.4*p.z)/186.,(p.y+.23*p.x)/91.)).rgb;
        float chips=dot(ridgeTex,vec3(.23,.64,.13)),stripes=dot(stratum,vec3(.23,.64,.13));
        vec3 outcrop=mix(vec3(.14,.16,.18),vec3(.69,.67,.62),smoothstep(.19,.66,.57*chips+.43*stripes));
        base=mix(base,outcrop*clamp(.6+.9*dot(base,vec3(.24,.60,.16)),.7,1.35),slabs*.75);
        base=mix(base,mix(base,vec3(dot(base,vec3(.3,.59,.11))),.28)*(.53+ridgeTex*1.67),rockiness*.64*(1.-smoothstep(260.,1400.,d)));
      }
      // In shade, a sky-facing granite surface retains its cool diffuse albedo.
      // Project two scales of photographic rock and its measured normal onto the cut face.
      float rocky=max(smoothstep(.16,.55,1.-nn.y)*(1.-forest*.93),smoothstep(490.,870.,p.y)*.68*(1.-mendVeg));
      rocky*=1.-max(snowfield,sheet);
      float axis=abs(nn.x)/(abs(nn.x)+abs(nn.z)+.0001);
      float horizon=p.y+.19*p.x-.11*p.z+7.*sin(p.z*.006)+3.4*sin(p.x*.011);
      vec2 slopeA=vec2(p.z,horizon)*vec2(.026,.040),slopeB=vec2(-p.x,horizon)*vec2(.026,.040);
      vec3 seams=mix(texture2D(ridgeRock,slopeB*.40).rgb,texture2D(ridgeRock,slopeA*.40).rgb,axis);
      vec3 skin=mix(texture2D(ridgeRock,slopeB).rgb,texture2D(ridgeRock,slopeA).rgb,axis);
      vec3 fracture=mix(texture2D(ridgeNormal,slopeB).rgb,texture2D(ridgeNormal,slopeA).rgb,axis)*2.-1.;
      vec3 tn=normalize(vec3(nn.z+.0001,0.,-nn.x)),bn=cross(nn,tn);
      vec3 faceN=normalize(nn+rocky*(tn*fracture.x+bn*fracture.y)*.94);
      float vein=dot(seams*.61+skin*.39,vec3(.26,.56,.18));
      float sunDot=dot(faceN,sun), reflectance=dot(base,vec3(.26,.55,.19));
      vec3 gray=mix(vec3(.25,.255,.25),vec3(.72,.70,.65),smoothstep(.19,.77,vein));
      gray*=.80+.27*clamp(reflectance*2.9,0.,1.)+.17*max(0.,sunDot);
      float nearFace=.88-.36*smoothstep(650.,3200.,d);
      // Stable aerial colour anchors the broad formations. Fine side-projected
      // fractures remain visible on a rock wall during the last part of an approach.
      base=mix(base,gray,rocky*nearFace*(.78-.30*smoothstep(240.,1600.,d)));
      if(d<5000.) {
        float crag=soilCapture(groundScan,p.xz/43.+p.y*.003,4.).r;
        base*=1.+(crag-.47)*.40*(1.-snowfield)*(1.-ice)*(1.-smoothstep(1700.,5000.,d));
      }
      float grain=.65;
      if(d<1200.)grain=texture2D(snow,p.xz*.12).r;
      base*=1.+(.25*(grain-.65))*max(ice,snowfield)*(1.-smoothstep(70.,1200.,d));
      vec3 measuredLight=texture2D(lightMap,uv).rgb;
      float front=measuredLight.b*(1.-smoothstep(4500.,4800.,q));
      float vert=smoothstep(.05,.86,1.-nn.y);
      if(front>.03) {
        vec3 wall=texture2D(face,vec2((p.x+.68*p.z)/208.,p.y/53.)).rgb;
        vec3 serration=texture2D(face,vec2((p.x+.34*p.z)/124.,p.z/110.+p.y/80.)).rgb;
        base=mix(base,mix(serration,wall,vert)*vec3(.92,1.,1.02),smoothstep(.03,.34,front)*(.72+.28*vert));
      }
      float light=dot(nn,sun);
      vec2 lightmap=measuredLight.rg;
      float sunlit=mix(1.,lightmap.r,1.-smoothstep(4400.,4800.,q));
      vec3 diffuse=mix(vec3(.82,.88,.95),vec3(1.12,1.04,.94),clamp(.34+.66*light,0.,1.)*sunlit);
      base*=mix(diffuse,vec3(1.),sheet*.51)*(.90+.10*lightmap.g);
      base+=vec3(.022,.025,.029)*(1.-sunlit)*rocky;
      base=clamp((base-.37)*1.035+.373,0.,1.);
      // Talus and mineral grains break into smaller scales at low altitude, with a
      // blue-grey ambient contribution on ridges away from the setting sun.
      if(d<520.) {
        vec3 micro=mix(soilCapture(groundScan,p.zy*.29,4.).rgb,soilCapture(groundScan,p.xy*.29,4.).rgb,axis);
        float granule=dot(micro,vec3(.26,.58,.16));
        float scree=clamp((granule-.38)*.91+(vein-.45)*.54,-.33,.37);
        base*=1.+rocky*scree*(1.-smoothstep(65.,520.,d));
      }
      base*=1.+snowfield*.28*(grain-.47)*(1.-smoothstep(120.,1050.,d));
      float alpineFloor=(1.-forest)*(1.-max(sheet,snowfield))*smoothstep(220.,710.,p.y)
                        *smoothstep(.45,.88,nn.y)*(1.-smoothstep(450.,1380.,d));
      if(alpineFloor>.001){
        vec3 capture=tundraColour(earth,p,nn,base,d);
        base=mix(base,capture,.86*alpineFloor);
      }
      vec2 ridgeUV=vec2(p.x,-p.z)/14400.+.5;
      float surveyed=1.-smoothstep(6960.,7200.,q);
      vec4 measured=texture2D(alpineRelief,clamp(ridgeUV,0.,1.));
      vec3 relief=measured.rgb;
      float exposed=clamp((measured.a-.24)/.76,0.,1.)*(1.-max(snowfield,sheet))*surveyed;
      if(exposed>.02 && d<9500.){
        // A nadir image contains almost no samples on a vertical surface. Map
        // the photographed glacially polished walls along the valley side and
        // follow the local strata dip; the survey determines exposure to view.
        float cliffWeight=smoothstep(.035,.62,1.-nn.y);
        vec2 wallUv=vec2((p.x*.79-p.z*.61)/145.,(p.y-.18*p.z+.09*p.x)/88.);
        vec2 floorUv=vec2(p.x*.69+p.z*.71,-p.z*.69+p.x*.71)/107.;
        float side=.18+.80*cliffWeight;
        vec2 drift=vec2(.052*sin(p.z*.013),.064*sin(p.x*.018));
        // Blend the samples, not their coordinates: mixing metre-based
        // coordinates by a varying normal would stretch the river banks.
        vec3 cliffPhoto=mix(texture2D(mountain,floorUv+drift).rgb,
                           texture2D(mountain,wallUv+drift).rgb,side);
        vec3 wide=mix(texture2D(mountain,floorUv*.46+.23).rgb,
                      texture2D(mountain,wallUv*.46+.41).rgb,side);
        float rockLuma=dot(.69*cliffPhoto+.31*wide,vec3(.24,.59,.17));
        float mineral=clamp((rockLuma-.075)*3.9,0.,1.);
        vec3 schist=mix(vec3(.168,.162,.152),vec3(.66,.64,.59),mineral);
        float grains=dot(mix(soilCapture(groundScan,floorUv*17.,4.).rgb,
                             soilCapture(groundScan,wallUv*17.,4.).rgb,side),vec3(.25,.56,.19));
        schist*=.86+.28*grains;
        float parent=dot(base,vec3(.25,.57,.18));
        schist*=clamp(.82+.45*parent,.80,1.13);
        float rockFace=exposed*(.74+.23*cliffWeight)*(1.-.72*alpineFloor)
                      *(1.-.32*smoothstep(2300.,9500.,d));
        rockFace*=mix(.28,1.,max(cliffWeight,smoothstep(150.,430.,p.y)))*(1.-mendVeg);
        base=mix(base,schist,rockFace);
      }
      // Signed local slope and curvature from the 3 m ArcticDEM. Lighting
      // follows the measured rock fins and ice cuts across the entire approach.
      if(surveyed>0.) {
        vec2 stride=vec2(.0014,0.);
        float surround=.25*(texture2D(alpineRelief,ridgeUV+stride).g+texture2D(alpineRelief,ridgeUV-stride).g
          +texture2D(alpineRelief,ridgeUV+stride.yx).g+texture2D(alpineRelief,ridgeUV-stride.yx).g);
        float facetDetail=(measured.g-surround)*2.;
        float rockExposure=max(exposed,.52*(1.-forest)*smoothstep(.14,.42,1.-nn.y));
        base*=exp2(facetDetail*surveyed*(.21+1.25*rockExposure+.70*sheet));
      }
      if(mendVeg>.01){
        // Spruce and hemlock stands are dark; alder and willow take the slide
        // tracks and the upper slopes and are a lighter, warmer green.
        float stand=mendNoise(p.xz/61.+vec2(3.7,9.1));
        float chute=mendNoise(vec2(p.x+p.z,p.x-p.z)*vec2(.019,.0062)+.013*p.y);
        float alder=smoothstep(.56,.76,chute+.28*smoothstep(260.,720.,p.y));
        vec3 canopyHue=mix(vec3(.205,.262,.196),vec3(.270,.315,.214),stand);
        canopyHue=mix(canopyHue,vec3(.355,.400,.232),alder);
        canopyHue=mix(canopyHue,vec3(.41,.40,.27),smoothstep(700.,1010.,p.y));
        vec2 crownAt=(p.xz+p.y*vec2(.31,-.27))/7.3;
        float crownPx=length(fwidth(crownAt));
        float crown=.90;
        if(crownPx<.75)crown=mix(mendCrowns(crownAt,sun.xz),.90,smoothstep(.22,.75,crownPx));
        crown=mix(1.,crown,smoothstep(70.,260.,d)*(1.-.45*alder))*1.08;
        float clump=mendNoise(p.xz/19.+vec2(.4*p.y/19.,0.));
        canopyHue*=crown*(.84+.32*mix(clump,.5,smoothstep(.3,1.2,length(fwidth(p.xz))/19.)));
        base=mix(base,canopyHue,mendVeg*.92);
      }
      float till=(1.-max(snowfield,sheet))*(1.-smoothstep(.29,.85,exposed))*smoothstep(.51,.90,nn.y);
      float lowWood=forest*(1.-smoothstep(320.,650.,p.y));
      base=regionalSoil(groundScan,p,nn,base,sun,d,lowWood,1.-smoothstep(2.,26.,abs(p.y)),till);
      float young=(1.-mendVeg)*(1.-max(snowfield,sheet))*(1.-smoothstep(170.,330.,p.y))
                  *smoothstep(.66,.90,nn.y)*smoothstep(.20,.60,mendExposed);
      if(young>.004){
        float px=length(fwidth(p.xz));
        float broad=mendNoise(p.xz/47.),mid=mendNoise(p.xz/11.+broad*1.7),fine=mendNoise(p.xz/2.3);
        mid=mix(mid,.5,smoothstep(3.,9.,px));fine=mix(fine,.5,smoothstep(.6,2.,px));
        base=mix(base,base*vec3(1.015,.975,.895)*(.86+.28*fine),young*.85);
        float scrub=smoothstep(.54,.68,.52*broad+.34*mid+.14*fine)*smoothstep(1.3,4.,p.y);
        float moss=smoothstep(.46,.66,.6*mendNoise(p.xz/27.+8.3)+.4*mid)*smoothstep(1.,2.4,p.y);
        base=mix(base,vec3(.37,.34,.22)*(.75+.5*fine),young*moss*.62);
        base=mix(base,mix(vec3(.215,.270,.160),vec3(.335,.375,.210),mid)*(.66+.68*fine),young*scrub*.9);
      }
      // Wet, silt-coated stones step the shore down into the water.
      if(p.y<2.4&&sheet<.5){
        float reach=.55+1.1*mendNoise(p.xz/5.7)+.45*mendNoise(p.xz/1.3);
        float wet=1.-smoothstep(.2,reach,p.y);
        base*=mix(vec3(1.),vec3(.58,.61,.60),wet*(1.-.5*snowfield));
      }
      ${window.aerieCloseMaterial?.fieldShader?`
      vec3 rockDx=dFdx(p),rockDy=dFdy(p);
      float dryRock=closeFieldWeight(rockDx,rockDy,d)*(1.-max(snowfield,sheet));
      dryRock*=smoothstep(4.,23.,p.y)*(1.-smoothstep(.31,.80,forest))*(.40+.54*exposed);
      if(dryRock>.006){
        float grain=fieldCloseRock(groundScan,p,rockDx,rockDy,nn,4.);
        base*=1.+dryRock*grain*.51;
      }
      `:''}
#ifdef MENDENHALL_BANK
      base=visitorShore(base,p,nn,d);
#endif
      float viewSky=mix(1.,relief.b,surveyed);
      float beam=mix(clamp(.45+1.6*light,0.,1.),relief.r,surveyed);
      beam*=1. /* direct terrain visibility */;
      float facet=mix(light,relief.g*2.-1.,surveyed*(1.-.83*forest));
      float incident=max(0.,facet);
      float shadow=beam*(.22+.78*sqrt(incident));
      vec3 diffuseSky=vec3(.66,.71,.77)*(.78+.24*viewSky);
      vec3 warmDirect=vec3(.74,.50,.27)*shadow;
      vec3 bounced=vec3(.085,.058,.040)*(1.-viewSky);
      base*=diffuseSky+bounced+warmDirect;
      // An oblique photograph retains the vertical seams and dirty mineral
      // bands which cannot be resolved in the overhead glacier survey.
      float terminus=smoothstep(.21,.65,front)*smoothstep(.20,.74,1.-nn.y);
      if(terminus>0.) {
        vec2 frontUV=vec2((p.x+.51*p.z)/179.,(p.y+3.5*sin(p.x*.016))/33.);
        float slab=texture2D(face,frontUV).g;
        frontUV.x+=(slab-.59)*.014*normalize(cameraPosition-p).x;
        // Directionally project the photographed Mendenhall fracture planes.
        // The raked, dusty top breaks into clean ice on the lee side of each cut.
        vec2 localCrack=vec2((p.x+.39*p.z)/114.,(p.y+.065*p.x)/32.);
        vec3 rake=texture2D(face,localCrack+vec2(.09*sin(p.z*.014),.06*sin(p.x*.021))).rgb;
        vec3 fractured=mix(texture2D(face,frontUV).rgb,rake,.57);
        float darkSeam=1.-smoothstep(.24,.52,dot(fractured,vec3(.22,.64,.14)));
        vec3 iceSky=diffuseSky+warmDirect+vec3(.115,.136,.146);
        fractured*=iceSky*mix(vec3(1.),vec3(.63,.84,.91),darkSeam);
        base=mix(base,fractured,terminus*.76);
      }
      vec3 V=normalize(cameraPosition-p),H=normalize(sun+V);
      float sheen=pow(max(0.,dot(H,faceN)),30.)*(1.-.85*forest);
      base+=vec3(.125,.124,.108)*beam*sheen*(.38*rocky+sheet);
      /* landscape alaska */
      float nearAir=exp(-max(0.,cameraPosition.y+p.y)/1250.);
      float mendIced=0.;
#ifndef MENDENHALL_BANK
      // The tongue is painted once, from the photograph outward. The mapped
      // polygon has ruler-straight sides, so near them the photograph says
      // where rock begins.
      vec2 footX=dFdx(p.xz),footY=dFdy(p.xz);
      vec3 shot=mendSurvey;float iceAt=0.;
      if(sheet>.004&&d<9800.){
        // The front has retreated since the photograph: lake green there is ice.
        float drowned=smoothstep(.008,.035,shot.g-shot.r)*smoothstep(.01,.04,shot.g-shot.b)*smoothstep(60.,18.,p.y);
        shot=mix(shot,vec3(.55,.585,.605),drowned);
        float inner=texture2D(iceDetail,iuv,4.5).b;
        float edge=1.-smoothstep(.60,.99,inner);
        float lum=dot(shot,vec3(.3,.57,.13));
        float stony=smoothstep(.52,.36,lum+.10*(mendNoise(p.xz/23.)-.5))+smoothstep(.01,.06,shot.g-shot.b);
        iceAt=sheet*(1.-clamp(stony,0.,1.)*edge);
        iceAt=smoothstep(.30,.70,iceAt+(mendNoise(p.xz/11.)-.5)*.55*edge)*(1.-smoothstep(8500.,9800.,d));
      }
      if(iceAt>.002){
        float px=length(abs(footX)+abs(footY))+.001;
        vec4 flow=mendFlow(p.xz);
        float s=flow.x,c=flow.y;vec2 T=flow.zw,N=vec2(-T.y,T.x);
        float lum=dot(shot,vec3(.3,.57,.13));
        float softLum=dot(texture2D(localPhoto,uvLocal,3.2).rgb,vec3(.3,.57,.13));
        // The satellite gives light and dark and where rubble lies; the rest is
        // laid out along the flow.
        float wAcross=abs(dot(footX,N))+abs(dot(footY,N))+.001,wDown=abs(dot(footX,T))+abs(dot(footY,T))+.001;
        vec3 alb;vec2 grad;float debris,dust,bare,sunCut,skyCut;
        mendTongue(p,V,nn,sun,s,c,T,wAcross,wDown,lum,softLum,smoothstep(.35,.8,iceAt),alb,grad,debris,dust,bare,sunCut,skyCut);
        float firn=smoothstep(430.,640.,p.y)*(1.-debris);
        // Height gradient of everything finer than the survey mesh. Ice stands
        // in sharp ribs, so the hummocks are ridged rather than rounded.
        vec3 h1=mendNoiseD(vec2(c/17.,s/26.));
        float fold1=h1.x>.5?-1.:1.;
        grad+=(N*h1.y/17.*(1.-smoothstep(3.,12.,wAcross))+T*h1.z/26.*(1.-smoothstep(5.,16.,wDown)))*fold1*2.4;
        vec3 h2=mendNoiseD(vec2(c/4.3,s/7.1)+3.1);
        float fold2=h2.x>.5?-1.:1.;
        grad+=(N*h2.y/4.3+T*h2.z/7.1)*fold2*1.05*(1.-smoothstep(.8,3.,px));
        float ridge=1.-abs(2.*h2.x-1.);
        float ridgeFade=1.-smoothstep(1.,4.,px);
        float hollow=(1.-smoothstep(.05,.55,ridge))*ridgeFade*(1.-debris);
        alb*=(1.+(ridge-.55)*.48*ridgeFade)*(1.+(h1.x-.5)*.22*(1.-smoothstep(3.,12.,px))*(1.-debris));
        alb=mix(alb,alb*vec3(.80,.86,.91),hollow*.55);
        float crust=1.;
        if(d<300.){
          vec3 h3=mendNoiseD(p.xz/.83+h2.x);
          grad+=h3.yz/.83*(h3.x>.5?-1.:1.)*.17*(1.-smoothstep(.12,.5,px));
          float grit=mendNoise(p.xz/.21);
          float nearGrain=1.-smoothstep(140.,300.,d);
          crust=1.+(.42*(h3.x-.5)+.34*(grit-.5)*(1.-smoothstep(.04,.14,px)))*nearGrain;
          // Dirt settles into the pits of the crust.
          crust*=1.-.55*smoothstep(.64,.84,mendNoise(p.xz/.47+7.))*(1.-smoothstep(.1,.35,px))*(.35+.65*dust);
          crust*=1.-.40*smoothstep(.62,.80,mendNoise(p.xz/3.7+h2.x*2.))*dust*(1.-smoothstep(.8,2.5,px));
        }
        alb*=crust;
        if(debris>.05&&d<900.){
          float rocks=mendNoise(p.xz/1.7),stones=mendNoise(p.xz/.53+4.);
          float fade=1.-smoothstep(.2,1.2,px);
          alb*=1.+debris*((rocks-.5)*1.5*(1.-smoothstep(.8,3.,px))+(smoothstep(.62,.80,stones)*1.5-.40)*fade);
        }
        // Surveyed crevasses where the finer lidar covers the tongue.
        vec3 recorded=nn;float highRes=0.,depression=0.;
        if(p.z< -1370.){
          bool northern=p.z< -3500.;
          vec2 origin=northern?vec2(960.,-4700.):vec2(145.,-3000.);
          vec2 iceOffset=p.xz-origin;
          if(min(iceOffset.x,iceOffset.y)>0.&&max(iceOffset.x,iceOffset.y)<1100.){
            vec2 texel=iceOffset+vec2(northern?10.:1130.,10.);
            vec4 field=texture2D(crevasseSurvey,vec2(texel.x/3360.,1.-texel.y/1120.));
            vec2 lean=field.rg*2.-1.;
            recorded=normalize(vec3(lean.x,sqrt(max(.0001,1.-dot(lean,lean))),lean.y));
            float side=min(min(iceOffset.x,iceOffset.y),min(1100.-iceOffset.x,1100.-iceOffset.y));
            highRes=field.a*smoothstep(0.,90.,side);
            depression=smoothstep(.50,.86,field.b)*highRes;
          }
        }
        vec3 base3=normalize(mix(nn,recorded,highRes*.85));
        float steep=smoothstep(.028,.16,1.-nn.y);
        // Crevasses: across the flow where the ice stretches over a steeper bed,
        // and slanting up-glacier from the dragging sides.
        float sides=smoothstep(230.,480.,abs(c));
        float patchy=mendNoise(vec2(c/210.,s/170.));
        float openT=clamp(.30+.55*steep+.30*smoothstep(-1900.,-1250.,p.z)+.55*irr.r+1.0*(patchy-.48),0.,.90)*(1.-.55*sides);
        float openM=clamp(sides*(.40+.5*steep+1.0*(.56-patchy)),0.,.80);
        vec2 slit=mendSlit(s+c*c/2400.,c,21.,48.,openT,2.35);vec2 A=T;float gap=21.;
        vec2 short_=mendSlit(s*.985+c*.17+c*c/2900.,c,12.7,27.,openT*.78,1.05);
        if(short_.y-abs(short_.x)>slit.y-abs(slit.x)){slit=short_;gap=12.7;}
        vec2 slant=mendSlit((s-abs(c))*.707,(s+abs(c))*.707,15.,56.,openM,1.8);
        if(slant.y-abs(slant.x)>slit.y-abs(slit.x)){slit=slant;A=normalize(T-sign(c)*N);gap=15.;}
        if(d<380.){
          vec2 fine=mendSlit(s*.94+c*.34,c*.94-s*.34,6.3,15.,openT*.72+.14,.27);
          if(fine.y-abs(fine.x)>slit.y-abs(slit.x)){slit=fine;A=normalize(T*.94+N*.34);gap=6.3;}
        }
        float halfW=slit.y,off=slit.x;
        // Screen footprint measured across the slit, so lines stay crisp when
        // the eye runs along them.
        float wide=abs(dot(footX,A))+abs(dot(footY,A))+.001;
        // Rubble and brown rock in the photograph hide slits and meltwater.
        float icy=(1.-smoothstep(.35,.85,debris))*smoothstep(-.12,-.02,shot.b-shot.r);
        float open=smoothstep(.0,.18,halfW)*icy;
        float cover=clamp((halfW-abs(off))/max(wide,.05)+.5,0.,1.)*min(1.,2.*halfW/max(wide,.05))*open;
        // Unresolved fields read as their average.
        float farField=smoothstep(.22,.55,wide/gap);
        cover=mix(cover,(openT+openM*.7)*.12*icy,farField);
        // Lips sag into the slit and the ice between rises into a rib.
        float lip=(1.-smoothstep(halfW,halfW+1.3+halfW,abs(off)))*open*(1.-farField);
        grad+=A*sign(off)*lip*1.05;
        grad+=A*sin(off/gap*6.2832)*.20*openT*mendNoise(p.xz/29.)*(1.-farField)*(1.-debris);
        vec3 mendN=normalize(vec3(base3.x-grad.x*base3.y,base3.y,base3.z-grad.y*base3.y));
        float sky=(.74+.26*viewSky)*skyCut;
        vec3 tongue=mendShade(mendLit(alb,mendN,sun,beam*sunCut,sky),mendN,sun,beam*sunCut);
        vec3 H=normalize(V+sun);
        tongue+=vec3(.95,.80,.60)*pow(max(0.,dot(mendN,H)),48.)*.20*beam*(1.-debris)*(1.-firn);
        tongue+=vec3(.20,.21,.23)*pow(1.-clamp(dot(mendN,V),0.,1.),4.)*(1.-debris)*.40;
        tongue=mix(tongue,mendLit(vec3(.34,.46,.55),mendN,sun,beam,sky),depression*.55*icy*smoothstep(-.05,.02,shot.b-shot.r));
        // Look down into the slit: the eye meets the far wall at a depth set by
        // the viewing angle, and ice takes the red out of light within metres.
        float across=dot(-V.xz,A)/max(.10,abs(V.y));
        float facing=across<0.?-1.:1.;
        float depth=max(0.,halfW-facing*off)/max(abs(across),.03);
        depth=min(depth,3.+halfW*6.);
        float onWall=max(0.,dot(-facing*A,sun.xz));
        float sunDepth=2.*halfW*sun.y/max(.06,onWall);
        float lit=(1.-smoothstep(sunDepth*.7,sunDepth*1.3,depth))*beam;
        // The far wall: dense blue ice, lit where it faces the sun, fading to
        // navy as the daylight runs out below.
        vec3 wallN=normalize(vec3(-facing*A.x,.25,-facing*A.y));
        vec3 inside=mendLit(vec3(.38,.54,.64),wallN,sun,lit,sky)*.86;
        // Red is gone within a metre or two of ice, green a little later.
        inside=mix(inside,vec3(.018,.072,.125),1.-exp(-depth/(.55+halfW*.45)));
        // Only the first metre of the far lip is pale.
        inside*=.72+.55*exp(-depth*1.7);
        // Far off a slit is a thin grey-blue shadow, not a bright ribbon.
        inside=mix(inside,vec3(.150,.215,.285),smoothstep(.7,3.,wide)*.75);
        inside=mix(inside,vec3(.185,.250,.320),farField);
        tongue*=1.+lip*(1.-cover)*.36*sign(off*facing);
        tongue=mix(tongue,inside,cover);
        // Broken, standing ice where the slope is steep near the lake.
        float steeps=smoothstep(.11,.32,1.-nn.y)*(1.-smoothstep(70.,150.,p.y))*smoothstep(-1900.,-1500.,p.z);
        if(steeps>.01){
          float run=p.x*.80+p.z*.60+6.*mendNoise(p.xz/31.);
          vec3 cliff=mendCliff(face,vec2(run,p.y),p.y,.12,mendN,V,sun,beam,px);
          tongue=mix(tongue,cliff,steeps*.55*(1.-debris*.5));
        }
        // Bare ice keeps some of its blue through the grade.
        vec3 toned=pow(max(tongue,vec3(0.)),vec3(1./2.2));
        base=mix(base,mix(mendGrey(toned),toned,bare*.55),iceAt);
        mendIced=iceAt;
        faceN=mendN;
      }
      // Lying snow: white, softly shaded, blue in shadow, pitted by the sun.
      float snowAt=max(snowfield,0.)*(1.-iceAt)*(1.-mendVeg);
      if(snowAt>.01){
        float px=length(abs(footX)+abs(footY))+.001;
        // Ragged melt margins finer than the photograph.
        float ragged=(mendNoise(p.xz/5.3)+mendNoise(p.xz/17.)-1.)*(1.-smoothstep(3.,14.,px));
        snowAt=smoothstep(.34,.56,snowAt+ragged*.55);
        float lum=dot(mendSurvey,vec3(.3,.57,.13));
        vec3 alb=vec3(.80,.825,.855)*clamp(.30+.90*lum,.62,1.08);
        alb=mix(alb,alb*vec3(.86,.83,.78),smoothstep(.55,.80,mendNoise(p.xz/41.))*.6);
        vec2 grad=vec2(0.);
        vec3 w1=mendNoiseD(vec2(dot(p.xz,vec2(.94,.34))/19.,dot(p.xz,vec2(-.34,.94))/47.));
        grad+=(vec2(.94,.34)*w1.y/19.+vec2(-.34,.94)*w1.z/47.)*1.5*(1.-smoothstep(4.,13.,px));
        vec3 w2=mendNoiseD(vec2(dot(p.xz,vec2(.94,.34))/5.1,dot(p.xz,vec2(-.34,.94))/1.9));
        grad+=(vec2(.94,.34)*w2.y/5.1+vec2(-.34,.94)*w2.z/1.9)*.13*(1.-smoothstep(.4,1.5,px));
        if(d<170.){
          vec3 cup=mendNoiseD(p.xz/.62+w2.x*1.7);
          grad+=cup.yz/.62*(cup.x>.5?-1.:1.)*.27*(1.-smoothstep(.12,.55,px))*(1.-smoothstep(80.,170.,d));
          // Dust collects on the floor of each cup.
          alb*=1.-.20*smoothstep(.50,.82,cup.x)*(1.-smoothstep(.15,.6,px));
        }
        vec3 mendN=normalize(vec3(nn.x-grad.x*nn.y,nn.y,nn.z-grad.y*nn.y));
        vec3 snowLight=mendShade(mendLit(alb,mendN,sun,beam,.78+.22*viewSky),mendN,sun,beam)+vec3(.008,.012,.018);
        if(d<70.){
          float grain=mendHash(floor(p.xz*23.)+floor(V.xz*61.));
          snowLight+=vec3(1.6,1.45,1.2)*step(.988,grain)*beam*pow(max(0.,dot(mendN,normalize(V+sun))),6.)*(1.-smoothstep(25.,70.,d));
        }
        base=mix(base,pow(max(snowLight,vec3(0.)),vec3(1./2.2)),snowAt*.96);
      }
#endif
      // The survey pass lays one smooth, sky blue smear over floors and walls.
      // Dry ground off the glacier is drawn here from its own materials.
      // Rubble inside the mapped glacier outline is drawn as ground, without plants.
      float mendOff=max(1.-smoothstep(0.,.2,sheet),1.-smoothstep(.05,.55,mendIced));
      float mendBarren=1.-smoothstep(0.,.2,sheet);
      float mendBloom=0.,mendGrit=0.;
      // Pale gravel low in the valley is not snow, however bright the survey saw it.
      // No summer snow lies on the lower walls; sunlit pale rock only looks like it.
      float mendDry=mendOff*(1.-max(snowfield,smoothstep(.57,.72,surveyLum))*smoothstep(260.,520.,p.y))*smoothstep(.12,.6,p.y)
                    *(1.-smoothstep(560.,780.,p.y))*(1.-smoothstep(4200.,6800.,d));
      if(mendDry>.004){
        float px=length(fwidth(p))+.001;
        // Footprint without the grazing stretch, for patch edges in the middle distance.
        float midPx=sqrt(length(dFdx(p.xz))*length(dFdy(p.xz)))+.001;
        float side=smoothstep(.3,.7,abs(nn.x)/(abs(nn.x)+abs(nn.z)+.001));
        float fineSee=1.-smoothstep(.7,2.6,px),grainSee=1.-smoothstep(.18,.7,px);
        float speck=mendNoise(mat2(.8,.6,-.6,.8)*p.xz/.34)-.5,pebble=mendNoise(mat2(.6,-.8,.8,.6)*p.xz/.85+4.)-.5;
        float speckSee=1.-smoothstep(.10,.34,px),pebbleSee=1.-smoothstep(.25,.85,px);
        float soil=smoothstep(.7,2.4,p.y)*mendBarren,knob=0.;
        vec3 mendN=nn,ground=vec3(.4),floorHue=vec3(.4);
        // Hillside or outwash flat: one ragged line between them, not a blend.
        float steepEnough=smoothstep(.015,.10,1.-nn.y);
        float hillAt=(1.-nn.y)*4.2+clamp((p.y-12.)/28.,0.,1.)*1.1*steepEnough
                     +((mendNoise(p.xz/13.)-.5)*.8+(mendNoise(p.xz/3.1+5.)-.5)*.4)*steepEnough;
        float hillEdge=clamp(fwidth(hillAt),.02,.3);
        float hill=smoothstep(.85-hillEdge,.85+hillEdge,hillAt);
        // The ice left this flat in ridges. Stony crests stay bare and grey; alder
        // closes the hollows between them, with one ragged edge and no half tones.
        float zoneAt=mendNoise(vec2(p.x/120.+.7*mendNoise(p.xz/53.),p.z/44.+.9*mendNoise(p.xz/71.+5.)))*.68
                     +mendNoise(p.xz/29.+9.)*.32+(mendNoise(p.xz/7.5+3.)-.5)*.16
                     +(mendNoise(p.xz/2.6)-.5)*.08*fineSee;
        float zoneE=clamp(fwidth(zoneAt),.006,.05);
        float alder=smoothstep(.530-zoneE,.530+zoneE,zoneAt);
        float fringe=smoothstep(.445,.485,zoneAt)*(1.-alder);
        if(hill<.999){
          // Outwash: till gravel, knobs of ice polished rock, moss, low willow and
          // lupine, drawn from photographed ground so it stays sharp near the eagle.
          vec2 gravA,gravB;float gravW;fieldCoordinates(p.xz,gravA,gravB,gravW);
          vec3 fineStone=fieldBlend(groundScan,gravA/2.7,gravB/2.7,gravW,5.).rgb;
          vec3 cobbleStone=fieldBlend(groundScan,gravB/11.+.37,gravA/11.+.71,1.-gravW,5.).rgb;
          float chips=dot(fineStone,vec3(.30,.56,.14))/.49,rocks=dot(cobbleStone,vec3(.30,.56,.14))/.49;
          vec2 warp=vec2(mendNoise(p.xz/37.),mendNoise(p.xz/37.+7.));
          float silt=.65*mendNoise(p.xz/21.+2.2*warp)+.35*mendNoise(mat2(.8,.6,-.6,.8)*p.xz/6.3+warp*3.);
          vec3 floorHue=mix(vec3(.270,.274,.270),vec3(.440,.433,.412),smoothstep(.34,.66,silt));
          // Damp hollows hold dark silt; a brown stain marks old water lines.
          floorHue*=mix(vec3(1.),vec3(.72,.73,.72),smoothstep(.62,.72,mendNoise(p.xz/8.7+23.+2.*warp)));
          floorHue*=mix(vec3(1.),vec3(1.04,.98,.89),smoothstep(.55,.75,mendNoise(p.xz/13.+41.)));
          floorHue*=clamp(1.+.90*(chips-1.),.45,1.6)*clamp(1.+.80*(rocks-1.),.50,1.5);
          floorHue*=1.+.45*speck*speckSee+.40*pebble*pebbleSee;
          // Pebbles, cobbles and boulders dropped by the ice, thick on the bare
          // crests, each lit on the sun side with its own shadow.
          vec2 stoneSun=normalize(sun.xz+vec2(.001));
          float strewn=(1.-.72*fringe)*(1.-alder)*(.55+.9*mendNoise(p.xz/11.+61.));
          for(int k=0;k<3;k++){
            float metres=k==0?.47:k==1?1.35:4.1,spx=px/metres;
            // Flat painted stones and their shadows read as dashes at a
            // shallow look, so they stop where relief can no longer be faked.
            float see=(1.-smoothstep(.36,.95,spx))*(1.-smoothstep(12.,18.,d));
            if(see<=0.)continue;
            vec4 st=mendStone(p.xz/metres+float(k)*19.7,stoneSun,(k==0?.80:k==1?.62:.34)*strewn,spx);
            vec3 rock=mix(vec3(.140,.147,.154),vec3(.610,.598,.566),st.w*st.w)*st.y*(.62+.40*chips);
            floorHue*=1.-.66*st.z*see;
            floorHue=mix(floorHue,rock,st.x*see);
          }
          knob=smoothstep(.57,.67,mendNoise(p.xz/31.+7.)*.8+mendNoise(p.xz/9.)*.2+.16*(chips-1.)+(1.-nn.y)*1.3);
          if(knob>.002){
            vec3 slab=mix(vec3(.365,.362,.350),vec3(.545,.530,.500),mendNoise(vec2(p.x/6.,p.z/8.)));
            slab*=1.+.22*(mix(.5,mendNoise(vec2(p.x/.8,p.z/1.9)),grainSee)-.5);
            slab*=clamp(1.+.80*(chips-1.),.55,1.4)*clamp(1.+.55*(rocks-1.),.7,1.35)*(1.+.55*speck*speckSee+.40*pebble*pebbleSee);
            float crack=max(mendJoint(p,vec3(.90,0.,.44),13.,px),mendJoint(p,vec3(-.31,0.,.95),19.,px));
            slab*=1.-.24*crack;
            slab=mix(slab,vec3(.250,.290,.140),crack*smoothstep(.45,.65,mendNoise(p.xz/4.+8.))*.8);
            floorHue=mix(floorHue,slab,knob);
          }
          float soil=smoothstep(.7,2.4,p.y)*mendBarren;
          vec4 leaves=fieldBlend(groundScan,gravA/3.4+.19,gravB/3.4+.53,gravW,7.);
          float sprig=dot(leaves.rgb,vec3(.30,.56,.14))/.47;
          float ragged=(mix(.5,mendNoise(p.xz/1.6),fineSee)-.5)*.34+(leaves.a-.5)*.30*fineSee;
          float mossy=.62*mendNoise(p.xz/13.+4.)+.38*mix(.5,mendNoise(p.xz/3.3),fineSee);
          float mossBase=mossy+ragged*.6,mossAt=mossBase+.16*(speck*speckSee+pebble*pebbleSee);
          float mossEdge=clamp(fwidth(mossBase),.008,.12);
          float moss=smoothstep(.54-mossEdge,.54+mossEdge,mossAt)*soil*(1.-.75*knob)*mix(.08,1.,fringe);
          vec3 turf=mix(vec3(.190,.240,.100),vec3(.285,.280,.150),smoothstep(.42,.66,mendNoise(p.xz/8.3+21.)));
          turf*=clamp(1.+.95*(sprig-1.),.45,1.7)*(1.+.80*speck*speckSee+.55*pebble*pebbleSee);
          floorHue=mix(floorHue,turf,moss*.93);
          float drift=smoothstep(.62,.74,mendNoise(p.xz/7.3+41.)+.10*(mendNoise(p.xz/1.7)-.5))*soil*(1.-knob);
          // Ragged spikes set off the grid, not round spots.
          vec2 spike=p.xz*vec2(3.3,3.3),cellAt=floor(spike);
          vec2 off=vec2(mendHash(cellAt+5.),mendHash(cellAt+11.))-.5;
          float head=step(.76,mendHash(cellAt))*smoothstep(.40,.08,length((fract(spike)-.5-off*.5)*vec2(1.,1.35)))
                     *smoothstep(.36,.68,mendNoise(p.xz/.065))*1.3;
          mendBloom=drift*mix(min(head,1.),.035,smoothstep(.07,.24,px))*(1.-smoothstep(.5,.9,px))*(1.-hill);
          floorHue=mix(floorHue,floorHue*vec3(.78,1.02,.66),drift*.6);
          float reachWet=.55+1.1*mendNoise(p.xz/5.7)+.45*mendNoise(p.xz/1.3);
          // Past the reach of single stones: tussocks, straw, gravel washes, willow
          // scrub and erratics, kept sharp out to 400 m.
          float midSee=smoothstep(30.,80.,d)*(1.-smoothstep(360.,560.,d));
          if(midSee>.001){
            vec2 sk=mat2(.83,.56,-.56,.83)*p.xz;
            float e=clamp(midPx*.07,.008,.12),fineHold=1.-smoothstep(1.5,3.2,midPx);
            float straw=smoothstep(.57-e,.57+e,mendNoise(sk/3.3+31.)*.64+mendNoise(sk/1.25+3.)*.36)*fineHold;
            floorHue=mix(floorHue,vec3(.455,.425,.265)*(.82+.36*mendNoise(sk/.9)),straw*midSee*.60*(.08+.92*fringe));
            float wash=smoothstep(.60-e,.60+e,mendNoise(vec2(sk.x/7.,sk.y/9.)+2.4*mendNoise(sk/17.))*.60+mendNoise(sk/3.1+13.)*.28
                                          +mendNoise(sk/1.3+4.)*.12);
            float stipple=mendNoise(sk/1.05+2.);
            floorHue=mix(floorHue,mix(vec3(.265,.270,.270),vec3(.500,.495,.475),smoothstep(.38,.62,stipple)),wash*midSee*.66);
            float tus=mendNoise(sk/2.3)*.60+mendNoise(sk/.95+7.)*.40;
            float tuft=smoothstep(.59-e,.59+e,tus)*fineHold*(1.-.8*wash);
            floorHue=mix(floorHue,mix(vec3(.125,.170,.078),vec3(.235,.265,.110),mendNoise(sk/11.)),tuft*midSee*.82*(.10+.90*fringe));
            vec2 toSun=normalize(sun.xz+vec2(.001));
            float willowPx=midPx/4.2;
            if(willowPx<.85){
              vec4 low=mendScrub(p.xz/4.2+57.,toSun,.02+.40*fringe,.85,willowPx);
              float show=midSee*soil*(1.-smoothstep(.45,.85,willowPx));
              floorHue*=1.-.42*low.z*(1.-low.x)*show;
              floorHue=mix(floorHue,mix(vec3(.140,.205,.095),vec3(.290,.330,.130),low.w)*low.y,low.x*show);
            }
          }
          // Bare moraine: cold grey rubble with boulders, each lit on one side.
          float rubble=(1.-fringe)*(1.-alder);
          if(rubble>.01){
            floorHue=mix(floorHue,vec3(dot(floorHue,vec3(.30,.56,.14)))*vec3(.94,.99,1.04),rubble*.80);
            float coarse_=mix(.5,mendNoise(p.xz/3.1+19.),1.-smoothstep(1.3,3.,midPx));
            float fine_=mix(.5,mendNoise(mat2(.6,-.8,.8,.6)*p.xz/1.15),1.-smoothstep(.5,1.3,midPx));
            floorHue*=(1.-.08*rubble)*(1.+rubble*(.62*(coarse_-.5)+.60*(fine_-.5)));
            // Mats of moss and mountain avens, and young willow and alder
            // that have taken the silt between the stones.
            float mat_=smoothstep(.62,.70,mendNoise(p.xz/5.1+71.)*.7+mendNoise(p.xz/1.4+13.)*.3)*soil*rubble;
            floorHue=mix(floorHue,mix(vec3(.180,.205,.092),vec3(.300,.285,.130),mendNoise(p.xz/3.+5.))*(.75+.5*chips),mat_*.82);
            float shrubPx=midPx/2.7;
            if(shrubPx<.85){
              vec4 sh=mendScrub(p.xz/2.7+131.,normalize(sun.xz+vec2(.001)),.03+.26*smoothstep(.45,.70,mendNoise(p.xz/29.+83.)),.82,shrubPx);
              float show=rubble*soil*smoothstep(25.,60.,d)*(1.-smoothstep(.5,.85,shrubPx));
              floorHue*=1.-.45*sh.z*(1.-sh.x)*show;
              floorHue=mix(floorHue,mix(vec3(.150,.205,.115),vec3(.335,.385,.215),sh.w)*sh.y,sh.x*show);
            }
          }
          floorHue*=mix(vec3(1.),vec3(.56,.57,.55),1.-smoothstep(.2,reachWet,p.y));
          ground=floorHue;
        }
        if(hill>.001){
          // Broken schist and granite: flat faces, ledges, lichen and black seeps.
          vec3 q=p+vec3(1.,0.,1.)*(mendNoise(p.xz/43.)-.5)*16.;
          vec4 fa=vec4(0.,0.,0.,mendWall(q,side,vec2(13.,9.))),fb=vec4(0.,0.,0.,mendWall(q,side,vec2(3.7,2.7)));
          #ifdef AERIE_CRAG_DIP
            fa=aerieCragFacet(q/vec3(13.,9.,13.));fb=aerieCragFacet(q/vec3(3.7,2.7,3.7)+31.);
          #endif
          vec3 lean=fa.xyz*.62*(1.-smoothstep(2.5,6.,px))+fb.xyz*.40*(1.-smoothstep(.8,2.2,px));
          vec3 rockN=normalize(nn-(lean-nn*dot(lean,nn)));
          float lv=(q.y+.23*q.x-.14*q.z)/6.5+.7*fa.w;
          float lw=clamp(fwidth(lv),.004,1.),lf=fract(lv);
          float ledgeSee=(1.-smoothstep(.10,.34,lw))*smoothstep(.36,.52,mendNoise(q.xz/17.+floor(lv)*7.3));
          float riser=smoothstep(.76-lw,.76+lw,lf)*ledgeSee;
          float tread=(1.-smoothstep(.13-lw,.13+lw,lf))*smoothstep(0.,lw,lf)*ledgeSee;
          vec3 stone=mix(vec3(.285,.292,.295),vec3(.600,.585,.550),smoothstep(.22,.78,.62*fa.w+.38*fb.w));
          stone=mix(stone,vec3(.455,.425,.375),smoothstep(.58,.63,mendNoise(q.xz/29.+q.y/11.))*.38);
          stone*=1.+.34*(mix(.5,mendNoise(vec2(mix(p.x,p.z,side)/1.1,p.y/.7)),fineSee)-.5)+.30*speck*speckSee;
          float lichAt=.7*mendNoise(q.xz/2.9+q.y*.37)+.3*mix(.5,mendNoise(q.xz/.9+q.y*1.3+9.),grainSee);
          float lichEdge=clamp(fwidth(lichAt),.01,.2);
          stone=mix(stone,vec3(.610,.650,.525),smoothstep(.585-lichEdge,.585+lichEdge,lichAt)*.65*(1.-smoothstep(1.2,3.,px)));
          float seep=mendNoise(vec2((mix(p.x,p.z,side)+1.4*mendNoise(p.xz/4.))/2.3,p.y/19.));
          stone*=1.-.40*smoothstep(.61,.67,seep)*smoothstep(.10,.25,1.-nn.y)*(1.-smoothstep(1.2,3.,px));
          stone*=1.-.55*riser;
          stone=mix(stone,vec3(.250,.290,.125),tread*.8);
          // Sedge and moss mats lie on the gentler ground, with torn edges.
          float herbAt=.55*mendNoise(p.xz/8.)+.3*mendNoise(p.xz/2.6+3.)+.15*mix(.5,mendNoise(p.xz/.9+7.),grainSee)
                       +(nn.y-.83)*1.2+.3*tread;
          float herbEdge=clamp(fwidth(herbAt),.01,.2);
          float herb=smoothstep(.52-herbEdge,.52+herbEdge,herbAt)*mendBarren*smoothstep(.42,.62,nn.y);
          vec3 sward=mix(vec3(.200,.275,.105),vec3(.405,.390,.190),smoothstep(.40,.62,mendNoise(p.xz/15.+21.)));
          sward*=1.+.60*(mix(.5,mendNoise((p.xz+p.y*.8)/.8),fineSee)-.5)+.8*speck*speckSee+.5*pebble*pebbleSee;
          ground=mix(floorHue,mix(stone,sward,herb),hill);
          mendN=normalize(mix(nn,rockN,hill*(1.-herb)));
        }
        // Alder, willow and young spruce stand over both, crown by crown.
        float lowWood=1.-smoothstep(70.,260.,p.y);
        float chute=smoothstep(.54,.66,mendNoise(vec2(mix(p.x,p.z,side)/37.,p.y/240.)));
        float hillFill=.42+.34*lowWood+.28*chute+.3*forest-.46*smoothstep(.30,.50,1.-nn.y)
                       +(mendNoise(p.xz/61.+11.)-.5)*.8;
        float floorFill=mix(.015+.14*fringe,.92,alder);
        float fill=clamp(mix(floorFill,hillFill,hill),0.,mix(.92,.80,hill))*soil*(1.-.5*knob);
        // A thicket is one dark mass under its crowns and shades the stones beside it.
        float flatSoil=(1.-hill)*soil;
        ground*=1.-.30*flatSoil*(1.-alder)*smoothstep(.492,.528,zoneAt);
        ground=mix(ground,vec3(.092,.128,.062)*(.70+.60*mendNoise(p.xz/3.7+1.)),alder*flatSoil*.88);
        float mendBrush=alder*flatSoil;
        if(fill>.01){
          vec2 crownAt=(p.xz+p.y*vec2(.20,-.17))/3.4;
          float crownPx=length(fwidth(crownAt));
          // cover, light on the crown, shadow on the ground, hue
          vec4 bush=vec4(fill*.78,1.,fill*.30,.5);
          if(crownPx<.85)bush=mix(mendScrub(crownAt,normalize(sun.xz),fill,mix(.80,1.,hill),crownPx),
                                  bush,smoothstep(.42,.85,crownPx));
          float conifer=smoothstep(.40,.58,mendNoise(p.xz/47.+vec2(3.7,9.1))+.26*lowWood+.2*forest-.22)*hill;
          vec3 leaf=mix(vec3(.130,.200,.100),vec3(.245,.312,.122),.6*mendNoise(p.xz/19.+2.)+.4*bush.w);
          leaf=mix(leaf,mix(vec3(.075,.155,.135),vec3(.150,.235,.160),bush.w),conifer);
          // On the open flat the willows are low and catch less of a side light.
          leaf*=mix(mix(1.,bush.y,.55)*.92,bush.y,hill);
          leaf*=mix(1.,(.50+mendNoise(p.xz/8.5+6.))*(.66+.68*mendNoise(p.xz/3.1+2.)),alder*(1.-hill));
          leaf*=1.+.95*(mix(.5,mendNoise(vec2(p.x+.7*p.y,p.z-.6*p.y)/.55),1.-smoothstep(.12,.45,px))-.5)
                  +.60*(mix(.5,mendNoise(vec2(p.x-.4*p.y,p.z+.8*p.y)/1.3+9.),1.-smoothstep(.35,1.2,px))-.5);
          #ifdef AERIE_MID
          // Photographed leaves break each painted crown into sprays.
          {
            vec2 at=(p.xz+p.y*vec2(.37,-.29))/1.9;
            vec4 sprays=aerieSoilAt(11.,at,dFdx(at),dFdy(at));
            if(sprays.r>=0.)leaf*=clamp(pow(aerieSoilLum(sprays.rgb)/.224,.55),.45,1.7);
          }
          #endif
          ground*=1.-mix(.34,.56,hill)*bush.z*(1.-bush.x);
          ground=mix(ground,vec3(.075,.105,.058),smoothstep(.50,.80,fill)*.80*hill);
          ground=mix(ground,leaf,bush.x);
          mendBrush=max(mendBrush,bush.x);
          mendN=normalize(mix(mendN,nn,bush.x));
        }
        // Far slopes read by their own relief and cover. Gullies run down the
        // fall line, alder and grass fill the slide tracks, spruce holds the
        // ribs, cliffs break out where it steepens, and crowns stay single for
        // as long as they are wider than a pixel.
        float farSlope=hill*soil*smoothstep(130.,330.,d);
        if(farSlope>.01){
          float bend=mendNoise(vec2(p.y/53.,(p.x+p.z)/210.))*34.+mendNoise(vec2(p.y/17.,(p.x-p.z)/90.))*9.;
          vec3 gx=mendNoiseD(vec2((p.x+bend)/61.,p.y/260.)),gz=mendNoiseD(vec2((p.z+bend)/61.+31.,p.y/260.));
          vec3 fx=mendNoiseD(vec2((p.x+bend*1.5)/19.,p.y/71.+7.)),fz=mendNoiseD(vec2((p.z+bend*1.5)/19.+11.,p.y/71.+7.));
          float g1=mix(gx.x,gz.x,side),g2=mix(fx.x,fz.x,side);
          // Height of rib over gully, sloped across the hill, lights one flank.
          vec3 across=vec3(gx.y*(1.-side),0.,gz.y*side)*(26./61.)
                     +vec3(fx.y*(1.-side),0.,fz.y*side)*(5./19.)*(1.-smoothstep(3.,9.,px));
          vec3 ribbed=normalize(nn-(across-nn*dot(across,nn)));
          float cone=step(.5,side+(mendNoise(p.xz/31.)-.5)*.6),along=mix(p.x,p.z,cone),steep=1.-nn.y;
          float rag=mendNoise(vec2(along/8.,p.y/6.))-.5,upper=smoothstep(240.,640.,p.y);
          float rockAt=steep+rag*.14+(g1-.5)*.16+(mendNoise(vec2(along/63.,p.y/29.)+9.)-.5)*.22;
          float rockW=smoothstep(.335,.395,rockAt);
          float chute=smoothstep(.52,.39,g1*.72+g2*.28+rag*.10)
                      *smoothstep(.34,.56,mendNoise(vec2((p.x+p.z)/170.,p.y/520.)+3.));
          float stand=smoothstep(.46,.56,mendNoise(vec2(along/74.,p.y/103.)+5.)+(g1-.5)*.55+rag*.22-upper*.30)*(1.-chute);
          vec3 alderC=mix(vec3(.180,.248,.108),vec3(.310,.360,.138),smoothstep(.32,.68,mendNoise(vec2(along/27.,p.y/19.))));
          vec3 cover=mix(alderC,vec3(.420,.408,.220),upper*.7*smoothstep(.35,.65,mendNoise(p.xz/44.+9.)));
          cover=mix(cover,vec3(.070,.116,.092),stand);
          cover=mix(cover,vec3(.385,.445,.168),chute*.90);
          cover=mix(cover,vec3(.345,.338,.308),smoothstep(.33,.25,g1*.72+g2*.28+rag*.05)*chute*.85);
          // Granite and schist: dark water streaks down the face and ledges
          // across it, the ledges holding brush.
          if(rockW>.001){
            float drip=mendNoise(vec2(along/13.,p.y/23.));
            float streak=smoothstep(.56,.74,mendNoise(vec2((along+bend*.5+7.*drip)/6.3,p.y/41.)))
                         *smoothstep(.42,.66,mendNoise(vec2(along/37.,p.y/57.)+2.));
            float shelf=p.y+.42*along+14.*mendNoise(vec2(along/31.,p.y/37.))+4.*mendNoise(vec2(along/8.,p.y/11.));
            float ledge=smoothstep(.58,.70,mendNoise(vec2(along/43.,shelf/6.3)+4.)*.6+mendNoise(vec2(along/7.5,shelf/3.4))*.4);
            vec3 rockC=mix(vec3(.300,.308,.310),vec3(.520,.505,.468),smoothstep(.30,.70,mendNoise(vec2(along/23.,p.y/15.))*.7+g2*.3));
            rockC*=(1.-.40*streak)*(1.+.30*(mendNoise(vec2(along/2.6,p.y/4.1))-.5)*(1.-smoothstep(1.,3.,px)));
            rockC=mix(rockC,vec3(.175,.238,.118),ledge*.8*(1.-.5*smoothstep(3.,8.,px)));
            // Brush runs down the face in tongues and splits the outcrop.
            rockW*=1.-.85*smoothstep(.50,.66,mendNoise(vec2((along+.5*p.y+6.*drip)/14.,p.y/39.)+13.));
            cover=mix(cover,rockC,rockW);
          }
          // Alder and willow stand as separate clumps with black gaps between,
          // and each clump is made of crowns lit from above.
          vec2 brushAt=vec2(mix(p.x,p.z,cone),p.y);
          float open_=(1.-.85*rockW)*(1.-.60*chute)*(1.-stand);
          float clumpPx=px/9.;
          if(clumpPx<.75){
            float clump=mendCrowns(brushAt/vec2(9.5,7.5)+13.,vec2(.36,.93));
            float see=(1.-smoothstep(.35,.75,clumpPx))*open_;
            cover*=mix(1.,.28+.76*clump,see);
            cover=mix(cover,vec3(.040,.066,.042),smoothstep(.80,.60,clump)*see*.62);
          }
          float cpx=px/mix(3.6,5.2,stand);
          if(cpx<1.){
            float crown=mendCrowns(brushAt/(mix(3.6,5.2,stand)*vec2(1.,mix(1.05,1.5,stand))),vec2(.36,.93));
            cover*=mix(1.,crown*crown*.55+crown*.45,(1.-smoothstep(.45,1.,cpx))*(1.-.85*rockW)*(1.-.55*chute)*mix(.90,1.,stand));
          }
          // Spruce: thick in the stands, stragglers up their edges and in the
          // brush, taking over from the built trees as those thin out.
          float spireSee=smoothstep(170.,420.,d)*(1.-smoothstep(3.5,6.5,px));
          if(spireSee>.01){
            float near_=mendNoise(vec2(along/74.,p.y/103.)+5.)+(g1-.5)*.55+rag*.22-upper*.30;
            float share=max(.86*smoothstep(.42,.56,near_),.17*smoothstep(.45,.65,mendNoise(vec2(along/31.,p.y/47.)+2.)))
                        *(1.-.92*chute)*(1.-.75*rockW)*(1.-.8*upper);
            vec2 spire=mendSpires(brushAt/vec2(5.2,12.5),share,max(px,.3)/5.2);
            cover=mix(cover,mix(vec3(.036,.064,.056),vec3(.112,.165,.100),spire.y),spire.x*spireSee);
          }
          // Brush grows in masses some strides across; ravines are shaded.
          cover*=1.+(mendNoise(vec2(along/11.,p.y/8.)+17.)-.5)*.52*(1.-rockW)*(1.-smoothstep(4.,10.,px));
          cover*=mix(.55,1.36,smoothstep(.24,.76,g1*.66+g2*.34))*mix(1.,1.28,chute);
          ground=mix(ground,cover,farSlope);
          mendN=normalize(mix(mendN,ribbed,farSlope));
        }
        // Far off the crowns stand a few pixels apart: what shows between the trunks
        // is their own shaded floor, not pale till.
        float farWood=smoothstep(.01,.20,forest)*smoothstep(1050.,1550.,d)*smoothstep(1.,2.5,p.y)*(1.-smoothstep(220.,430.,p.y));
        ground=mix(ground,vec3(.085,.122,.072)*(.72+.56*mendNoise(p.xz/13.+2.)),farWood*.92);
        // Neutral fill from the sky, the low sun, and the slope's own facing.
        float toSun=max(0.,dot(mendN,sun));
        float roof=.5+.5*dot(mendN,normalize(vec3(sun.x,1.1,sun.z)));
        vec3 lit=vec3(.93,.95,.95)*(.46+.74*roof)*(.82+.18*viewSky)*(1.-.30*beam*toSun)
                 +vec3(.56,.42,.26)*beam*(.20+.80*sqrt(toSun));
        // Silt and gravel under an open sky are grey; the low sun warms them little.
        mendGrit=(1.-hill)*(1.-.55*alder);
        lit*=mix(vec3(1.),vec3(.82,.865,.915),mendGrit);
        // The painting keeps its greens. Its greys and browns give way to the
        // survey and the photographed ground beneath, by two fifths near the
        // eye and by half farther out.
        float leafy=max(smoothstep(.10,.26,(ground.g-ground.b)/max(ground.g,.001))
                        *(1.-smoothstep(.05,.15,(ground.r-ground.g)/max(ground.r,.001))),
                        smoothstep(.04,.16,(ground.g-ground.r)/max(ground.g,.001)));
        base=mix(base,ground*lit,mendDry*.93*mix(mix(.6,.5,smoothstep(12.,25.,d)),1.,leafy));
        #ifdef AERIE_MID
        // Grain, stones and low plants go on the mixture, once. The call above
        // the painting held them back for these pixels.
        base=pow(max(aerieCoveredGround(pow(max(base,vec3(0.)),vec3(2.2)),p,nn,sun,
            smoothstep(.2,1.4,p.y)*(1.-.75*mendBrush)*smoothstep(.25,.85,1.-.87*sheet)
              *smoothstep(.4,.8,p.y)*(1.-smoothstep(540.,580.,p.y))*(1.-smoothstep(4000.,4400.,d)),
            .6*mendBrush,1.-smoothstep(.5,2.2,p.y),beam),vec3(0.)),vec3(1./2.2));
        #endif
      }
      // The buried east margin of the tongue: grey brown till on ice, which shows
      // faintly through. Without it the satellite's shade reads as a black sheet.
      // Its ends wander over the slope; a straight line in the map reads as a cut.
      float tillEnd=p.z+260.*(mendNoise(p.xz/170.+p.y/110.)-.5)+90.*(mendNoise(p.xz/43.+p.y/31.+7.)-.5);
      float buried=max(smoothstep(.02,.25,sheet),smoothstep(190.,330.,p.x)*smoothstep(-1640.,-1420.,tillEnd)*(1.-smoothstep(-1010.,-790.,tillEnd)))
                   *smoothstep(1.,4.,p.y)*(1.-smoothstep(430.,560.,p.y))*smoothstep(60.,200.,p.x)*(1.-smoothstep(4200.,6800.,d));
      if(buried>.004){
        buried*=1.-smoothstep(.27,.46,dot(base,vec3(.30,.56,.14)));
        float px=length(fwidth(p))+.001;
        vec2 flowAt=mat2(.80,.60,-.60,.80)*p.xz;
        float ridge=mendNoise(vec2(flowAt.x/15.+1.6*mendNoise(flowAt/70.),flowAt.y/110.));
        float heap=mendNoise(p.xz/19.),grit=mix(.5,mendNoise(p.xz/4.3+9.),1.-smoothstep(2.,5.,px));
        float stones=mix(.5,mendNoise(mat2(.6,-.8,.8,.6)*p.xz/1.6),1.-smoothstep(.6,1.6,px));
        vec3 till=mix(vec3(.560,.430,.295),vec3(.820,.670,.500),smoothstep(.32,.68,ridge*.6+heap*.4));
        till*=(.60+.80*grit)*(.78+.44*stones);
        // Boulders, lit toward the sun and dark below.
        vec2 cell=floor(flowAt/7.),at=fract(flowAt/7.)-.5-(vec2(mendHash(cell+3.),mendHash(cell+9.))-.5)*.5;
        float r=.08+.17*mendHash(cell+19.),se=clamp(px/7.,.01,.2),has=step(.55,mendHash(cell+27.))*(1.-smoothstep(3.,7.,px))*smoothstep(.78,.92,nn.y);
        vec2 toSk=mat2(.80,.60,-.60,.80)*normalize(sun.xz+vec2(.001));
        till*=1.-.45*(1.-smoothstep(r-se,r+se,length(at+toSk*r)))*has;
        till=mix(till,vec3(.840,.710,.550)*(1.+.55*clamp(dot(at/r,toSk),-.9,.9)),(1.-smoothstep(r-se,r+se,length(at)))*has);
        float show=smoothstep(.55,.68,mendNoise(vec2(flowAt.x/24.,flowAt.y/58.)+3.)*.66+mendNoise(p.xz/6.+1.)*.34);
        till=mix(till,vec3(.680,.740,.760)*(.82+.36*grit),show*.78);
        vec3 tillLit=vec3(.93,.95,.95)*(.50+.62*clamp(nn.y,0.,1.))+vec3(.40,.30,.19)*beam*max(0.,dot(nn,sun));
        base=mix(base,till*tillLit,buried*.94);
      }
      // Shaded wet rock and gravel are grey brown. Nothing dry off the ice is blue.
      float mendBlue=(base.b-max(base.r,base.g*.99))/max(.04,base.b);
      base=mix(base,vec3(dot(base,vec3(.30,.56,.14)))*mix(vec3(1.05,1.,.92),vec3(.975,1.,.99),mendGrit),
               smoothstep(-.02,.07,mendBlue)*mendOff*(1.-smoothstep(.56,.72,dot(base,vec3(.3,.56,.14)))));
      // Lupine is the one violet thing here, so it goes on after that guard.
      base=mix(base,vec3(.50,.28,.56)*(.55+dot(base,vec3(.30,.56,.14))),mendBloom*mendDry);
      float againstSun=pow(max(0.,dot(-V,sun)),3.);
      float haze=1.-exp(-d*(.000025+.000054*nearAir)*(1.+.45*againstSun));
      base=mix(base,mix(vec3(.64,.70,.77),vec3(.88,.79,.71),againstSun),haze);
      gl_FragColor=vec4(base,1.);}`});
  if(sceneGeodata){delete ground.uniforms.earth;Object.assign(ground.uniforms,sceneGeodata.uniforms);ground.fragmentShader=sceneGeodata.ground(ground.fragmentShader);}
  const terrainLods=[],indexLods=new Map();
  function gridIndex(nx,nz,pitch){
    const key=nx+'/'+nz+'/'+pitch;
    if(indexLods.has(key))return indexLods.get(key);
    const w=nx+1,ix=[],index=(x,z)=>z*w+x;
    for(let j=0;j<nz;j+=pitch)for(let i=0;i<nx;i+=pitch){
      const r=Math.min(nx,i+pitch),b=Math.min(nz,j+pitch),a=index(i,j),c=index(r,j),d=index(i,b),e=index(r,b);
      if(pitch===1||i>0&&j>0&&r<nx&&b<nz||r-i<2||b-j<2){ix.push(a,d,c,d,e,c);continue;}
      // Preserve every external edge vertex while decimating the interior; adjacent levels share their boundary.
      const edge=[a];
      for(let z=j+(i===0?1:b-j);z<=b;z+=(i===0?1:b-j))edge.push(index(i,z));
      for(let x=i+(b===nz?1:r-i);x<=r;x+=(b===nz?1:r-i))edge.push(index(x,b));
      for(let z=b-(r===nx?1:b-j);z>=j;z-=(r===nx?1:b-j))edge.push(index(r,z));
      for(let x=r-(j===0?1:r-i);x>i;x-=(j===0?1:r-i))edge.push(index(x,j));
      const center=index((i+r)>>1,(j+b)>>1);
      for(let t=0;t<edge.length;t++)ix.push(center,edge[t],edge[(t+1)%edge.length]);
    }
    const Type=w*(nz+1)>65535?Uint32Array:Uint16Array;
    const out=new THREE.BufferAttribute(new Type(ix),1);indexLods.set(key,out);return out;
  }
  let prevLodX=Infinity,prevLodY=Infinity,prevLodZ=Infinity;
  function updateTerrainLOD(player){
    if(!player||Math.abs(player.x-prevLodX)+Math.abs(player.y-prevLodY)+Math.abs(player.z-prevLodZ)<45)return;
    prevLodX=player.x;prevLodY=player.y;prevLodZ=player.z;
    for(const t of terrainLods){
      const dx=Math.max(t.x0-player.x,0,player.x-t.x1),dz=Math.max(t.z0-player.z,0,player.z-t.z1);
      const range=Math.hypot(dx,dz);
      // Keep cliff and ice silhouettes resolved across the valley. Flat terraces
      // can spend the same pixel error budget on fewer vertices.
      const sharp=t.relief>240;
      const pitch=t.mesh.material.userData.steepSurvey?(range<280?1:range<740?2:range<1700?4:8):
        (t.outer||range<(sharp?2650:1450))?1:range<(sharp?6400:3300)?2:t.nx>=120?4:2;
      if(t.pitch!==pitch){t.regular=gridIndex(t.nx,t.nz,pitch);t.pitch=pitch;}
      const grid=t.mesh.geometry;
      const chosen=t.reduced?window.aerieTerrainIndices.select(grid,t.regular,t.reduced,range):t.regular;
      if(grid.index!==chosen)grid.setIndex(chosen);
    }
  }
  function patch(x0,z0,x1,z1,nx,nz,material=ground,outer=false){
    if(landmarkTerrain){
      const [l,t,r,b]=landmarkTerrain.rect;
      if(x0<r&&x1>l&&z0<b&&z1>t)landmarkGroundMaterials.add(material);
    }

    const w=nx+1,h=nz+1,vertices=new Float32Array(w*h*3),normal=new Float32Array(w*h*3);
    for(let j=0;j<h;j++)for(let i=0;i<w;i++){
      const k=j*w+i,x=x0+(x1-x0)*i/nx,z=z0+(z1-z0)*j/nz;
      vertices.set([x,elevation(x,z),z],k*3);
      const dx=elevation(x-3,z)-elevation(x+3,z),dz=elevation(x,z-3)-elevation(x,z+3);
      const inv=1/Math.hypot(dx,6,dz);normal.set([dx*inv,6*inv,dz*inv],k*3);

    }
    const g=new THREE.BufferGeometry();g.setAttribute('position',new THREE.BufferAttribute(vertices,3));g.setAttribute('normal',new THREE.BufferAttribute(normal,3));g.setIndex(gridIndex(nx,nz,1));g.computeBoundingSphere();const mesh=new THREE.Mesh(g,material);
    mesh.userData.reliefBase=true;
    mesh.userData.terrainCaster=true;
    scene.add(mesh);
    g.computeBoundingBox();
    if(scene.userData.flightGround?.refine(THREE,g,elevation,nx,nz))return;
    const reduced=window.aerieTerrainIndices?.forGrid('alaska',x0,z0,nx,nz,g);
    terrainLods.push({mesh,nx,nz,x0,z0,x1,z1,outer,pitch:1,regular:g.index,reduced,relief:g.boundingBox.max.y-g.boundingBox.min.y});
  }
  // A one-texel apron on each 3.6 km photographic tile preserves filtered continuity between survey panels.
  // Smaller mesh patches allow the renderer to cull unseen ridges. Five metre cells resolve the upper ice.
  for(let j=0;j<4;j++)for(let i=0;i<4;i++){
    const left=-7200+i*3600,top=-7200+j*3600;
    const material=new THREE.ShaderMaterial({uniforms:{...ground.uniforms,
      localPhoto:{value:map('alaska-ridge-'+j+'-'+i+'.webp')},photoRect:{value:new THREE.Vector4(left,top,3600,1/1200)}},
      vertexShader:ground.vertexShader,fragmentShader:ground.fragmentShader});
    for(let b=0;b<3;b++)for(let a=0;a<3;a++){
      const x=left+a*1200,z=top+b*1200;
      const icePatch=x>=-1200&&x<=1200&&z<=-400&&z>=-4800;
      const westCrest=x>=-3600&&x<-1200&&z>=-4800&&z<-1200;
      const fallsPatch=x===0&&z===0;
      const steps=fallsPatch?300:westCrest?300:icePatch?240:Math.max(Math.abs(x+600),Math.abs(z+600))<6250?120:75;
      if((x===0||x===-1200)&&z===1200){
        const bank=new THREE.ShaderMaterial({uniforms:{...material.uniforms,face:{value:shoreAtlas},blueIce:{value:bankDepositMap}},defines:{MENDENHALL_BANK:1},vertexShader:material.vertexShader,fragmentShader:material.fragmentShader});
        const creekBank=x===-1200?new THREE.ShaderMaterial({uniforms:{...bank.uniforms,
          crevasseSurvey:{value:map('alaska-steep-habitat.webp')}},defines:bank.defines,
          vertexShader:bank.vertexShader,fragmentShader:steepCreek.shade(bank.fragmentShader)}):null;
        if(creekBank)creekBank.userData.steepSurvey=true;
        for(let row=0;row<4;row++)for(let col=0;col<4;col++){
          const west=x+col*300,north=z+row*300;
          const inlandRefine=sceneGeodata?.terrain&&x===0&&col===1&&row===1;
          const divisions=inlandRefine?150:x<0?(col===3&&row===1?150:30):col===0&&row===1?150:col===0&&row===0?60:30;
          if(creekBank&&col===3&&(row===1||row===2)){
            for(let a=0;a<2;a++)for(let b=0;b<2;b++){
              const x0=west+150*a,z0=north+150*b;
              const intersectsSurvey=z0+150>1748&&z0<2040;
              const divisions=intersectsSurvey?120:75;
              patch(x0,z0,x0+150,z0+150,divisions,divisions,intersectsSurvey?creekBank:bank);
            }
          }else if(x===0&&col===0&&row===1&&window.mendenhallCoveGround){
            for(let a=0;a<2;a++)for(let b=0;b<2;b++){
              const x0=west+150*a,z0=north+150*b,n=b===0?150:75;
              patch(x0,z0,x0+150,z0+150,n,n,bank);
            }
          }else patch(west,north,west+300,north+300,divisions,divisions,bank);
        }
      }else patch(x,z,x+1200,z+1200,steps,steps,material);
    }
  }
  const edges=[-18000,-7200,7200,18000];
  // Keep the original 30 m crest samples. Split the outer apron so a glimpse
  // of one peak cannot submit an entire 14 km ridge in both views of the lake.
  for(let j=0;j<3;j++)for(let i=0;i<3;i++)if(i!==1||j!==1){
    for(let z=edges[j];z<edges[j+1];z+=3600)for(let x=edges[i];x<edges[i+1];x+=3600)
      patch(x,z,x+3600,z+3600,120,120,ground,true);
  }
  const shore=survey.shore.map(([x,z])=>({x,z}));const outline=new THREE.Shape((window.mendenhallCoveWaterOutline||survey.waterEdge).map(([x,z])=>new THREE.Vector2(x,-z)));
  const waters=map('waternormals.jpg',true);
  const lake=new Water(new THREE.ShapeGeometry(outline),{textureWidth:960,textureHeight:640,waterNormals:waters,sunDirection:sun,sunColor:0xffe9cd, waterColor:0x396c70,distortionScale:1.82,fog:true});
  lake.name="Lake surface";lake.rotation.x=-Math.PI/2;lake.position.y=.18;lake.material.uniforms.size.value=3.1;scene.add(lake);
  if(sceneGeodata)sceneGeodata.water(lake.material);
  if(landmarkTerrain?.watercourse)window.nuggetShallows(lake.material,map('alaska-nugget-shoal.webp'));
  const treeSections=[unpack(survey.trees),landmarkTerrain?.woodland||[],steepCreek.trees];
  const trees=[],firTrees=[],alderCrowns=[],cells=new Map(),cell=(x,z)=>Math.floor(x/48)*1024+Math.floor(z/48);
  const nuggetAlder={name:'Sitka alder',family:'shrub',shape:[.91,1,.95,.65,.16],aspect:1.04,tint:[.89,1.03,.72],stature:1};
  for(const treeData of treeSections)for(let i=0;i<treeData.length;i+=3){
    const x=treeData[i],z=treeData[i+1],packed=treeData[i+2];
    const creekTree=treeData===steepCreek.trees;
    const measured=creekTree||!!landmarkTerrain?.canopyObserved&&treeData===landmarkTerrain.woodland;
    if(!creekTree&&steepCreek.contains(x,z))continue;
    if(!measured&&landmarkTerrain?.canopyObserved?.(x,z))continue;
    const h=measured?(Math.abs(packed)%128)*.5:packed;
    const seed=measured?((Math.imul(x,73856093)^Math.imul(z,19349663))>>>0)/4294967296:((i*1583)%65521)/65521;
    const stream=channelAt(x,z);
    if(stream&&stream.distance<10+h*.20)continue;
    const y=elevation(x,z),alder=measured&&packed<0;
    const width=measured?Math.floor(Math.abs(packed)/128)*.5:h*(.30+.13*seed);
    const t={x,y,z,height:h,width,seed};
    if(creekTree){t.steepCreekStem=true;t.conifer=!alder;}
    if(alder){
      // These short, spreading forms are heights/widths of observed cover.
      // Sitka alder is the representative shrub recorded at the cascade.
      t.aerieSpecies=creekTree&&h>9.5?{name:'Black cottonwood',family:'broad',shape:[.30,.64,.98,.88,.34],aspect:1.04,tint:[.94,1.02,.77],stature:1}:nuggetAlder;
      alderCrowns.push(t);
    }else firTrees.push(t);
    trees.push(t);
    const id=cell(x,z);if(!cells.has(id))cells.set(id,[]);cells.get(id).push(t);
  }
  if(alderCrowns.length){
    const card=new THREE.PlaneGeometry(1,1);
    const geo=new THREE.InstancedBufferGeometry();
    geo.index=card.index;geo.setAttribute('position',card.attributes.position);geo.setAttribute('uv',card.attributes.uv);
    const roots=new Float32Array(alderCrowns.length*3),traits=new Float32Array(alderCrowns.length*3);
    alderCrowns.forEach((t,i)=>{
      roots.set([t.x,t.y-.09,t.z],i*3);traits.set([t.width,t.height,t.seed],i*3);
    });
    geo.setAttribute('crownRoot',new THREE.InstancedBufferAttribute(roots,3));
    geo.setAttribute('crownTrait',new THREE.InstancedBufferAttribute(traits,3));geo.instanceCount=alderCrowns.length;
    const material=new THREE.ShaderMaterial({side:THREE.DoubleSide,
      uniforms:{plates:{value:map('regional-crowns.webp')},surveyLight:{value:map('alaska-tree-light.webp')}},
      vertexShader:`attribute vec3 crownRoot,crownTrait;uniform sampler2D surveyLight;
        varying vec2 card;varying vec4 angles;varying float tone;
        void main(){
          vec3 center=crownRoot+vec3(0.,.50*crownTrait.y,0.);
          vec3 view=normalize(cameraPosition-center),right=normalize(vec3(view.z+.000001,0.,-view.x)),up=cross(view,right);
          float h=max(0.,view.y),span=sqrt(crownTrait.y*crownTrait.y*(1.-h*h)+crownTrait.x*crownTrait.x*h*h);
          vec3 pos=center+1.32*(right*position.x*crownTrait.x+up*position.y*span);
          float side=.5-.5*cos(atan(view.x,view.z)-6.283*crownTrait.z),tilt=smoothstep(.12,.59,h),over=smoothstep(.58,.96,h);
          angles=vec4((1.-tilt)*(1.-side),(1.-tilt)*side,tilt*(1.-over),over);
          card=clamp(uv,.005,.995);
          tone=(.84+.28*crownTrait.z)*(.75+.25*texture2D(surveyLight,.5+vec2(crownRoot.x,-crownRoot.z)/14400.).r);
          gl_Position=projectionMatrix*viewMatrix*vec4(pos,1.);
        }`,
      fragmentShader:`uniform sampler2D plates;varying vec2 card;varying vec4 angles;varying float tone;
        vec4 plate(float column){return texture2D(plates,vec2((column+card.x)*.25,(1.+card.y)*.125));}
        void main(){vec4 a=plate(0.),b=plate(1.),c=plate(2.),d=plate(3.);
          vec4 weights=angles*vec4(a.a,b.a,c.a,d.a);float coverage=dot(weights,vec4(1.));
          if(coverage<.19)discard;
          vec3 color=(weights.x*a.rgb+weights.y*b.rgb+weights.z*c.rgb+weights.w*d.rgb)/coverage;
          gl_FragColor=vec4(color*vec3(.83,.96,.72)*tone,1.);
        }`});
    window.aerieLens?.material(material);
    const thickets=new THREE.Mesh(geo,material);thickets.name='Nugget Falls · measured riparian thickets';
    // The small local array has one immutable draw. Clip it outside the survey
    // instead of re-filling a changing buffer each time the eagle banks.
    const box=new THREE.Box3();for(const t of alderCrowns){
      box.expandByPoint(new THREE.Vector3(t.x-t.width,t.y-1,t.z-t.width));
      box.expandByPoint(new THREE.Vector3(t.x+t.width,t.y+t.height+2,t.z+t.width));
    }
    geo.boundingBox=box;geo.boundingSphere=box.getBoundingSphere(new THREE.Sphere());scene.add(thickets);
  }
  // Calved blocks have a fractured crown, a sloping leeward shoulder, and a
  // wave-cut waterline. Collision queries use their actual upper triangles.
  const bergs=[],iceCaps=[];
  let randSeed=45078;const random=()=>((randSeed=(Math.imul(randSeed,1664525)+1013904223)>>>0)/4294967296);
  const driftMaterial=new THREE.ShaderMaterial({
    uniforms:{iceWall:{value:glacierFace},sun:{value:sun}},
    vertexShader:`varying vec3 wp,normalW;varying float tone,girth;
      void main(){
        girth=atan(position.z,position.x)*length(instanceMatrix[0].xyz);
        wp=(modelMatrix*instanceMatrix*vec4(position,1.)).xyz;
        vec3 centre=(modelMatrix*instanceMatrix*vec4(0.,0.,0.,1.)).xyz;
        tone=fract(sin(dot(centre.xz,vec2(12.9898,78.233)))*43758.5453);
        mat3 m=mat3(instanceMatrix);
        normalW=normalize(m*(normal/vec3(dot(m[0],m[0]),dot(m[1],m[1]),dot(m[2],m[2]))));
        gl_Position=projectionMatrix*viewMatrix*vec4(wp,1.);
      }`,
    fragmentShader:`uniform sampler2D iceWall;uniform vec3 sun;varying vec3 wp,normalW;varying float tone,girth;
      ${mendIceGLSL}
      void main(){
        vec3 n=normalize(normalW),V=normalize(cameraPosition-wp);
        float px=length(fwidth(wp))+.001;
        vec2 side=normalize(vec2(-n.z,n.x)+vec2(.00001));float run=girth;
        // Melting leaves hand-sized to arm-sized scallops over every face.
        vec3 g=mendNoiseD(vec2(run,wp.y*1.4)/.75+tone*17.),g2=mendNoiseD(wp.xz/.85+tone*31.);
        float fade=1.-smoothstep(.15,.7,px),flatish=smoothstep(.45,.80,n.y);
        vec3 bumped=normalize(n-(vec3(side.x,0.,side.y)*g.y+vec3(0.,1.4,0.)*g.z)*.24*fade*(1.-flatish)
                                -vec3(g2.y,0.,g2.z)*.26*fade*flatish);
        vec3 c=mendCliff(iceWall,vec2(run,wp.y)*3.+tone*47.,20.,.10,bumped,V,sun,1.,px*3.);
        // A block that has rolled over shows clear, dense blue ice.
        float rolled=smoothstep(.62,.80,tone);
        c=mix(c,mendLit(vec3(.10,.37,.53),bumped,sun,1.,1.)*(.75+.5*g.x)+vec3(.004,.045,.075),rolled*.72);
        vec3 alb=vec3(.76,.83,.89)*(.82+.34*g2.x);
        alb=mix(alb,vec3(.12,.10,.08),smoothstep(.66,.82,mendNoise(wp.xz/2.9+tone*9.))*step(.6,fract(tone*7.3))*.85);
        float crown=smoothstep(.20,.68,n.y)*smoothstep(-.2,.7,wp.y+mendNoise(wp.xz/1.3)-.5);
        c=mix(c,mendLit(alb,bumped,sun,1.,1.)*vec3(1.20,1.45,1.70),crown*(1.-rolled*.70));
        c+=vec3(.015,.100,.150)*pow(max(0.,dot(-V,sun)),3.)*(1.-crown*.6);
        float wet=1.-smoothstep(.08,.55,wp.y+.3*(g.x-.5));
        c=mix(c,c*vec3(.32,.58,.64)+vec3(.003,.026,.040),wet*.85);
        c+=vec3(1.3,1.05,.75)*pow(max(0.,dot(bumped,normalize(V+sun))),70.)*.5;
        gl_FragColor=vec4(mendHaze(pow(max(c,vec3(0.)),vec3(1./2.2)),wp,V,sun),1.);
      }`
  });
  for(let type=0;type<4;type++){
    const xyz=[],caps=[],edges=12+type*2;
    const ring=[],cap=[],shoulder=[],under=[];
    const crackAngle=type*1.4+.53;
    for(let j=0;j<edges;j++){
      const t=2*Math.PI*j/edges,edge=.81+.12*Math.sin(3*t+type)+.10*Math.cos(5*t+.72*type);
      const x=Math.cos(t)*edge,z=Math.sin(t)*edge;
      const rake=.32*x-.15*z,chip=j%5===type%4?.16:0;
      ring.push([x*.92,-.1+chip*.3,z*.92]);
      shoulder.push([x*(.85+chip),.29+rake+.17*Math.cos(4*t+type)-chip,z*(.88+chip)]);
      cap.push([x*.54-.13,.63+.25*Math.cos(t-crackAngle)+.13*Math.sin(3*t+type),z*.51+.08]);
      under.push([x*.73,-.55,z*.76]);
    }
    // Split each plane above water in four and push the corners in or out, so a
    // block shows fracture facets. A point shared by two planes moves the same way.
    const rough=v=>{
      const hash=k=>{const h=Math.sin(v[0]*k+v[1]*(k+31.7)+v[2]*(k+57.3)+type*5.9)*43758.5453;return h-Math.floor(h);};
      const out=1+(hash(91.7)-.5)*.24,waist=Math.abs(v[1]-.02)<.1?.90:1;
      return [v[0]*out*waist,v[1]+(v[1]>.05?(hash(47.3)-.5)*.16:0),v[2]*out*waist];
    };
    const flat=(v0,v1,v2,upper)=>{
      xyz.push(...v0,...v1,...v2);
      if(upper)caps.push([v0,v1,v2]);
    };
    function face(v0,v1,v2,upper=false){
      // The keel is never seen through silt, so it stays coarse.
      if(v0[1]<0.&&v1[1]<0.&&v2[1]<0.){flat(v0,v1,v2,upper);return;}
      // Weights are summed in a fixed order so neighbours meet exactly.
      const at=(i,j)=>{
        const parts=[[v0,2-i-j],[v1,i],[v2,j]].filter(part=>part[1]).sort((a,b)=>a[0][0]-b[0][0]||a[0][1]-b[0][1]||a[0][2]-b[0][2]);
        return rough([0,1,2].map(axis=>parts.reduce((sum,[v,w])=>sum+v[axis]*w,0)/2));
      };
      for(let i=0;i<2;i++)for(let j=0;i+j<2;j++){
        flat(at(i,j),at(i+1,j),at(i,j+1),upper);
        if(i+j<1)flat(at(i+1,j),at(i+1,j+1),at(i,j+1),upper);
      }
    }
    const peak=[-.14,.99-.055*type,.10];
    for(let j=0;j<edges;j++){
      const k=(j+1)%edges;
      for(const [low,high] of [[under,ring],[ring,shoulder],[shoulder,cap]]){
        face(low[j],high[j],low[k],true);face(low[k],high[j],high[k],true);
      }
      face(cap[j],peak,cap[k],true);
    }
    const g=new THREE.BufferGeometry();g.setAttribute('position',new THREE.Float32BufferAttribute(xyz,3));
    g.computeVertexNormals();g.computeBoundingSphere();iceCaps[type]=caps;
    const m=driftMaterial;
    const transforms=[];
    for(let k=0;k<85;k++){
      const x=-540+random()*870,z=-1270+random()*1380;
      if(elevation(x,z)>-1.6)continue;
      const s=1.3+Math.pow(random(),3)*(k<6?14.5:10),rx=s*(.76+.3*random()),rz=s*(.66+.72*random()),ry=s*(.24+.28*random()),yaw=random()*Math.PI;
      const obj=new THREE.Object3D();obj.position.set(x,-ry*.26,z);obj.rotation.y=yaw;obj.scale.set(rx,ry,rz);obj.updateMatrix();transforms.push(obj.matrix);
      bergs.push({x,z,rx,rz,ry,yaw,type});
    }
    const mesh=new THREE.InstancedMesh(g,m,transforms.length);transforms.forEach((m,k)=>mesh.setMatrixAt(k,m));mesh.computeBoundingSphere();scene.add(mesh);
  }
  // Split seracs share a photographed calving-face material. Each profile has
  // its own tilted cap, vertical fracture planes and wet blue waterline.
  const towerPositions=[],towerNormals=[],towerUvs=[],towerTint=[],towerIndex=[],pillars=[];
  let crystalSeed=728741;
  const uniform=()=>((crystalSeed=(Math.imul(crystalSeed,1664525)+1013904223)>>>0)/4294967296);
  function serac(x,z,rx,rz,rise,yaw,floating=false,great=false){
    const floor=floating?-.7:elevation(x,z)-4.2, sides=7+Math.floor(uniform()*3);
    const ring=[], top=[], samples=[];
    for(let j=0;j<sides;j++){
      const angle=(j+uniform()*.38)*Math.PI*2/sides;
      ring.push([Math.cos(angle)*(.85+uniform()*.24),Math.sin(angle)*(.86+uniform()*.27)]);
      top.push(.52+uniform()*.74);
    }
    let tiltX=(uniform()-.5)*.8,tiltZ=(uniform()-.5)*.6;
    let layer=[[-.15,.95],[.23,1.0],[.68,.95],[1,.78]];
    if(great){
      // A block that has rolled: a high shoulder, a broken crest and a wave cut
      // notch at the water with the ice above it overhanging.
      tiltX=.24;tiltZ=-.10;
      layer=[[-.15,.90],[.035,1.04],[.075,.78],[.14,.80],[.20,1.05],[.55,.90],[.80,.91],[1,.66]];
      const crest=[1.12,1.30,.98,.72,.40,.30,.52,.46,.86],reach=[1.14,.86,1.05,.70,1.10,.92,1.16,.74,.96];
      ring.length=top.length=0;
      for(let j=0;j<9;j++){const angle=j*Math.PI*2/9+(j%3)*.13;ring.push([Math.cos(angle)*reach[j],Math.sin(angle)*reach[j]]);top.push(crest[j]);}
    }
    function plane(vertices,tex){
      const o=towerPositions.length/3,a=new THREE.Vector3(...vertices[0]),b=new THREE.Vector3(...vertices[1]),c=new THREE.Vector3(...vertices[2]);
      const n=b.sub(a).cross(c.sub(a)).normalize();
      for(let k=0;k<vertices.length;k++){
        const v=vertices[k];towerPositions.push(...v);towerNormals.push(n.x,n.y,n.z);towerUvs.push(...tex[k]);
        const t=clamp((v[1]-floor)/rise,0,1);
        towerTint.push(t);
      }
      towerIndex.push(o,o+1,o+2);if(vertices.length===4)towerIndex.push(o,o+2,o+3);
    }
    function face(vertices,tex){
      // Large blocks are chipped into smaller planes; shared edges move together.
      if(rise<=9){plane(vertices,tex);return;}
      const amp=Math.min(rx,rz,rise)*.15,n=3,between=(p,q,t)=>p.map((v,i)=>v+(q[i]-v)*t);
      const knock=v=>{
        const h=k=>{const s=Math.sin(Math.round(v[0]*8)*k+Math.round(v[1]*8)*(k+31.7)+Math.round(v[2]*8)*(k+57.3))*43758.5453;return s-Math.floor(s)-.5;};
        return [v[0]+h(1.31)*amp,v[1]+h(2.17)*amp*.6,v[2]+h(3.07)*amp];
      };
      const [a,b,c,d]=vertices,[ta,tb,tc,td]=tex;
      if(d){
        const at=(i,k)=>knock(between(between(a,b,k/n),between(d,c,k/n),i/n)),uv=(i,k)=>between(between(ta,tb,k/n),between(td,tc,k/n),i/n);
        for(let i=0;i<n;i++)for(let k=0;k<n;k++){
          const q=[at(i,k),at(i,k+1),at(i+1,k+1),at(i+1,k)],w=[uv(i,k),uv(i,k+1),uv(i+1,k+1),uv(i+1,k)];
          plane([q[0],q[1],q[2]],[w[0],w[1],w[2]]);plane([q[0],q[2],q[3]],[w[0],w[2],w[3]]);
        }
      }else{
        const mixed=(p,q,r,i,k)=>p.map((v,m)=>v+(q[m]-v)*i/n+(r[m]-v)*k/n);
        const at=(i,k)=>knock(mixed(a,b,c,i,k)),uv=(i,k)=>mixed(ta,tb,tc,i,k);
        for(let i=0;i<n;i++)for(let k=0;i+k<n;k++){
          plane([at(i,k),at(i+1,k),at(i,k+1)],[uv(i,k),uv(i+1,k),uv(i,k+1)]);
          if(i+k<n-1)plane([at(i+1,k),at(i+1,k+1),at(i,k+1)],[uv(i+1,k),uv(i+1,k+1),uv(i,k+1)]);
        }
      }
    }
    const co=Math.cos(yaw),si=Math.sin(yaw);
    for(let k=0;k<layer.length;k++){
      const [level,scale]=layer[k], f=Math.max(0,level);
      samples.push(ring.map(([px,pz],j)=>{
        const w=scale*(.99+.045*Math.sin(j*4+k))*(great&&k>4?1+.13*Math.sin(j*2.7+k*1.9):1);
        const dx=(px*w+tiltX*f)*rx,dz=(pz*w+tiltZ*f)*rz;
        // The notch stays level with the lake while the top leans.
        const lean=great?(level<.3?1:top[j]+(1-top[j])*Math.max(0,(.55-level)/.35)):top[j];
        return [x+co*dx-si*dz,floor+rise*level*lean,z+si*dx+co*dz];
      }));
    }
    let u0=uniform()*4;
    for(let j=0;j<sides;j++){
      const j1=(j+1)%sides;
      const u1=u0+Math.hypot(samples[0][j][0]-samples[0][j1][0],samples[0][j][2]-samples[0][j1][2])/45;
      for(let k=0;k<layer.length-1;k++)face([samples[k][j],samples[k+1][j],samples[k+1][j1],samples[k][j1]],[[u0,layer[k][0]*rise/44],[u0,layer[k+1][0]*rise/44],[u1,layer[k+1][0]*rise/44],[u1,layer[k][0]*rise/44]]);
      const center=[x+(co*tiltX*rx-si*tiltZ*rz)*.8,floor+rise*.86,z+(si*tiltX*rx+co*tiltZ*rz)*.8];
      face([samples[layer.length-1][j],center,samples[layer.length-1][j1]],[[u0,.62],[(u1+u0)*.5,.85],[u1,.64]]);u0=u1;
    }
    const extent=Math.max(rx,rz)*1.5;
    const id=cell(x,z);if(!pillarCells.has(id))pillarCells.set(id,[]);
    const block={x,z,rx,rz,co,si,y:floor,h:rise,extent};
    pillarCells.get(id).push(block);pillars.push(block);
  }
  const pillarCells=new Map();
  for(let i=0;i<1300;i++){
    const x=-500+uniform()*1700,z=-2450+uniform()*1770;
    if(iceRelief(x,z)<3.7||elevation(x,z)<12)continue;
    const s=4.3+Math.pow(uniform(),2)*11.8;
    serac(x,z,s*(.7+uniform()*.6),s*(.64+uniform()*.45),s*(.53+uniform()*1.22),uniform()*.85-.42);
  }
  // These separated calved blocks form a navigable passage on open water.
  serac(-151,-1004,27,15,28,.16,true,true);serac(-79,-1025,15,22,22,-.27,true);
  serac(-174,-987,10,8,8,.38,true);serac(-57,-1006,7,11,9,.24,true);
  const cg=new THREE.BufferGeometry();cg.setAttribute('position',new THREE.Float32BufferAttribute(towerPositions,3));
  cg.setAttribute('normal',new THREE.Float32BufferAttribute(towerNormals,3));cg.setAttribute('uv',new THREE.Float32BufferAttribute(towerUvs,2));cg.setAttribute('layerT',new THREE.Float32BufferAttribute(towerTint,1));cg.setIndex(towerIndex);
  const crystalMaterial=new THREE.ShaderMaterial({side:THREE.DoubleSide,uniforms:{face:{value:glacierFace},grain:{value:snow},sun:{value:sun}},
    vertexShader:`attribute float layerT;varying vec2 st;varying vec3 n,p;varying float ht;void main(){st=uv;n=normal;p=position;ht=layerT;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
    fragmentShader:`uniform sampler2D face,grain;uniform vec3 sun;varying vec2 st;varying vec3 n,p;varying float ht;
      ${mendIceGLSL}
      void main(){
        vec3 V=normalize(cameraPosition-p),norm=normalize(n);if(dot(norm,V)<0.)norm=-norm;
        float px=length(fwidth(p))+.001;
        // Metres around the block, so neighbouring facets share one pattern.
        vec2 side=normalize(vec2(-norm.z,norm.x)+vec2(.00001));float run=st.x*45.;
        // Break the flat planes of the block into chipped facets.
        vec3 g=mendNoiseD(vec2(run,p.y*.6)/2.6+st*3.),g2=mendNoiseD(p.xz/1.3+st);
        float fade=1.-smoothstep(.5,2.,px),crown=smoothstep(.30,.75,norm.y)*smoothstep(.25,.6,ht+.35*(mendNoise(p.xz/2.6)-.5));
        vec3 chip=normalize(norm-(vec3(side.x,0.,side.y)*g.y+vec3(0.,1.,0.)*g.z)*(g.x>.5?-1.:1.)*.30*fade*(1.-crown)
                              -vec3(g2.y,0.,g2.z)*(g2.x>.5?-1.:1.)*.30*(1.-smoothstep(.3,1.,px))*crown);
        vec3 c=mendCliff(face,vec2(run,p.y)*1.6,p.y,.20,chip,V,sun,1.,px*1.6);
        vec3 alb=vec3(.74,.80,.86)*(.82+.36*g2.x);
        alb=mix(alb,vec3(.18,.155,.130),smoothstep(.66,.82,mendNoise(p.xz/7.3))*.55);
        // Rime and weathered crust still cling to the upper faces.
        float rime=smoothstep(.46,.70,mendNoise(vec2(run/7.,p.y/3.6))+.35*(mendNoise(vec2(run/1.9,p.y/1.3))-.5)+.30*(ht-.55));
        c=mix(c,mendLit(alb*1.10,chip,sun,1.,1.)*vec3(1.22,1.48,1.74),max(crown,rime*.62));
        // The great berg: a band of clear blue ice through it, and a blue
        // undercut where the lake has eaten in at the waterline. Laid on after
        // the haze, which holds back the blue of everything else.
        vec3 shown=mendHaze(pow(max(c,vec3(0.)),vec3(1./2.2)),p,V,sun);
        float greatOne=1.-step(38.,distance(p.xz,vec2(-151.,-1004.)));
        if(greatOne>.5){
          float wander=2.8*(mendNoise(vec2(p.x+p.z,p.y)/7.)-.5)+1.0*(mendNoise(vec2(p.x-p.z,p.y)/2.1)-.5);
          float across=dot(p-vec3(-151.,11.,-1004.),normalize(vec3(.46,.78,-.42)))+wander;
          float vein=max(1.-smoothstep(1.3,2.4,abs(across)),.7*(1.-smoothstep(.3,.8,abs(across-5.6))));
          float notch=1.-smoothstep(2.6,4.6,p.y+.8*wander);
          // Old fracture planes catch the light differently, facet by facet.
          shown*=.86+.24*clamp(.5+.9*dot(norm,sun)+.25*norm.y,0.,1.);
          shown=mix(shown,vec3(.30,.64,.86)*(.86+.28*g2.x),vein*.92);
          shown=mix(shown,vec3(.24,.55,.74)*(.82+.36*g.x),notch*.85);
        }
        gl_FragColor=vec4(shown,1.);}`});
  cg.computeBoundingSphere();const seracs=new THREE.Mesh(cg,crystalMaterial);
  seracs.userData.terrainCaster=true;
  seracs.name='Blue ice seracs and passage';scene.add(seracs);

  // The tongue ends in the lake as a broken wall of ice rather than a ramp. It
  // follows the mapped water edge wherever the survey has ice just behind it.
  {
    // Contour of the rendered ground just above the lake (the older mapped edge
    // lies inside the ice relief, so the surveyed heights are used instead).
    const step=5,x0=-190,z0=-1480,nx=108,nz=160,level=1.3;
    const heights=[];for(let j=0;j<=nz;j++)for(let i=0;i<=nx;i++)heights.push(elevation(x0+i*step,z0+j*step));
    const at=(i,j)=>heights[j*(nx+1)+i],points=new Map(),links=new Map();
    const cross=(i,j,k,l)=>{
      const key=i+','+j+','+k+','+l;
      if(!points.has(key)){const a=at(i,j),b=at(k,l),t=(level-a)/(b-a);points.set(key,[x0+(i+(k-i)*t)*step,z0+(j+(l-j)*t)*step]);}
      return key;
    };
    for(let j=0;j<nz;j++)for(let i=0;i<nx;i++){
      const hits=[];
      for(const [a,b,c,d] of [[i,j,i+1,j],[i+1,j,i+1,j+1],[i,j+1,i+1,j+1],[i,j,i,j+1]])
        if((at(a,b)>level)!==(at(c,d)>level))hits.push(cross(a,b,c,d));
      for(let h=0;h+1<hits.length;h+=2){
        for(const [u,v] of [[hits[h],hits[h+1]],[hits[h+1],hits[h]]]){if(!links.has(u))links.set(u,[]);links.get(u).push(v);}
      }
    }
    const used=new Set(),chains=[];
    // Open chains first, from their ends, then closed rings.
    for(const key of [...links.keys()].sort((a,b)=>links.get(a).length-links.get(b).length)){
      if(used.has(key))continue;
      const chain=[];let here=key;
      while(here){used.add(here);chain.push(points.get(here));here=links.get(here).find(k=>!used.has(k));}
      if(chain.length>8)chains.push(chain);
    }
    const around=(list,i,r,f)=>{let sum=0,n=0;for(let k=Math.max(0,i-r);k<=Math.min(list.length-1,i+r);k++){sum+=f(list[k]);n++;}return sum/n;};
    const posts=[];
    for(const chain of chains){
      const path=[];
      for(let i=0;i+1<chain.length;i++){
        const a=chain[i],b=chain[i+1],len=Math.hypot(b[0]-a[0],b[1]-a[1]);
        for(let t=0;t<len;t+=2.5)path.push([a[0]+(b[0]-a[0])*t/len,a[1]+(b[1]-a[1])*t/len]);
      }
      const line=path.map((q,i)=>[around(path,i,5,v=>v[0]),around(path,i,5,v=>v[1])]);
      const uphill=line.map(([x,z])=>{
        const gx=elevation(x+12,z)-elevation(x-12,z),gz=elevation(x,z+12)-elevation(x,z-12),l=Math.hypot(gx,gz)||1;
        return [gx/l,gz/l];
      });
      line.forEach(([x,z],i)=>{
        let lx=around(uphill,i,7,v=>v[0]),lz=around(uphill,i,7,v=>v[1]);const l=Math.hypot(lx,lz)||1;lx/=l;lz/=l;
        const iced=x>-150&&x<345&&z<-690&&z>-1470&&glacierDistance(x+lx*30,z+lz*30)>0&&elevation(x+lx*16,z+lz*16)>7;
        posts.push({x,z,lx,lz,tx:-lz,tz:lx,iced,rise:iced?Math.max(elevation(x+lx*10,z+lz*10),elevation(x+lx*22,z+lz*22)):0});
      });
      posts.push({iced:false,rise:0,gap:true});
    }
    const hash=k=>{const v=Math.sin(k*127.1+311.7)*43758.5453;return v-Math.floor(v);};
    const wave=s=>{const i=Math.floor(s),f=s-i,u=f*f*(3-2*f);return hash(i)*(1-u)+hash(i+1)*u;};
    const position=[],along=[],top=[],shadowed=[],rounded=[];
    const tri=(cap,...v)=>{for(const q of v){position.push(q[0],q[1],q[2]);along.push(q[3]);top.push(q[5]||cap);shadowed.push(q[4]||0);rounded.push(...(q[6]||[0,0,0]));}};
    const ease=(a,b,x)=>{const t=clamp((x-a)/(b-a),0,1);return t*t*(3-2*t);};
    // Blocks that have split from the brow and lean, the broken ice standing
    // behind them, and fallen slabs at the foot.
    const rubble=[];
    function leaner(x,z,base,height,wide,deep,yaw,leanX,leanZ,run,seed){
      const sides=5+Math.floor(hash(seed+.7)*2),co=Math.cos(yaw),si=Math.sin(yaw);
      const corner=Array.from({length:sides},(_,j)=>{
        const a=(j+.5*hash(seed+j*3.1))*Math.PI*2/sides,r=.72+.56*hash(seed+j*5.7+1.);
        return [Math.cos(a)*r*wide,Math.sin(a)*r*deep,hash(seed+j*9.3+2.)];
      });
      const ring=(level,scale,ragged)=>corner.map(([u,v,k],j)=>{
        const px=u*scale*(1+.22*(hash(seed+j*2.3+level*7.)-.5)),pz=v*scale;
        const y=base+height*level*(1-ragged*k);
        return [x+co*px-si*pz+leanX*height*level,y,z+si*px+co*pz+leanZ*height*level];
      });
      // Melt takes the edges off: the sides draw in toward a domed crest.
      const rings=[ring(0,1.12,0),ring(.55,.96,.10),ring(.88,.55+.22*hash(seed+4.4),.30)];
      // Rounded normals, out from the block's own axis and up toward the crest.
      const domed=(v,level)=>{
        const dx=v[0]-x-leanX*height*level,dz=v[2]-z-leanZ*height*level,l=Math.hypot(dx,dz)||1,up=level*level*1.15-.12;
        return [dx/l,up,dz/l];
      };
      for(let j=0;j<sides;j++){
        const k=(j+1)%sides;
        // A freshly split face is clear blue; most have weathered white.
        const fresh=hash(seed+j*13.1+.2)>.80?.45+.45*hash(seed+j*4.9):.12*hash(seed+j*2.2);
        let u=run;
        for(let l=0;l<2;l++){
          const a=rings[l][j],b=rings[l][k],c=rings[l+1][k],d=rings[l+1][j],u1=u+Math.hypot(b[0]-a[0],b[2]-a[2]);
          // The block shader reads height on the block from .21 to .39.
          const low=.21+.09*l,up=low+.09;
          const na=domed(a,l*.55),nb=domed(b,l*.55),nc=domed(c,.55+.33*l),nd=domed(d,.55+.33*l);
          tri(.3,[...a,u,fresh,low,na],[...b,u1,fresh,low,nb],[...c,u1,fresh*.5,up,nc]);
          tri(.3,[...a,u,fresh,low,na],[...c,u1,fresh*.5,up,nc],[...d,u,fresh*.5,up,nd]);
        }
      }
      const tip=rings[2].reduce((m,v)=>[m[0]+v[0]/sides,m[1]+v[1]/sides,m[2]+v[2]/sides],[0,0,0]);
      tip[1]+=height*(.06+.10*hash(seed+8.8));
      for(let j=0;j<sides;j++){
        const a=rings[2][j],b=rings[2][(j+1)%sides];
        tri(.39,[...a,run,0,.39,domed(a,.88)],[...b,run+3,0,.39,domed(b,.88)],[...tip,run+1.5,0,.39,[0,1,0]]);
      }
      const id=cell(x,z);if(!pillarCells.has(id))pillarCells.set(id,[]);
      const reach=Math.max(wide,deep)*1.1+Math.hypot(leanX,leanZ)*height*.6;
      const solid={x:x+leanX*height*.5,z:z+leanZ*height*.5,rx:reach,rz:reach,co:1,si:0,y:base,h:height+1,extent:reach*1.5};
      pillarCells.get(id).push(solid);pillars.push(solid);
    }
    let start=0;
    while(start<posts.length){
      if(!posts[start].iced){start++;continue;}
      let end=start,gap=0;
      for(let i=start;i<posts.length&&gap<9&&!posts[i].gap;i++){if(posts[i].iced){end=i;gap=0;}else gap++;}
      if(end-start>=16){
        const columns=[],plan=[];
        for(let i=start;i<=end;i++){
          const q=posts[i],s=i*2.5,taper=clamp(Math.min(i-start,end-i)/10,0,1);
          const rise=clamp(around(posts,i,6,v=>v.rise),9,32);
          // Towers stand proud of the front with deep slots between them.
          const u=(s+9*wave(s/31))/23,block=Math.floor(u),f=u-block,edge=Math.min(f,1-f);
          const slot=.07+.13*hash(block*7.7+1.3),stands=ease(slot,slot+.10,edge);
          const tower=hash(block*11.9+4.2)>.42,proud=tower?6+8*hash(block*5.3+2.9):1+3*hash(block*3.7+.4);
          let h=rise*(.62+.55*wave(s/47+3))*(tower?1.06+.42*hash(block*3.1+.7):.56+.30*hash(block*13.3));
          h=h*(.60+.40*stands)+6*Math.max(0,wave(s/8.5+7)-.52)/.48*stands;
          // Embayments where a slab has calved: lower, hollow at the foot, roofed above.
          const v=(s+17*wave(s/53+11))/97,bay=Math.floor(v);
          const calved=hash(bay*9.1+.3)>.30?1-ease(.11,.19,Math.abs(v-bay-.5)):0;
          h=clamp(h*(1-.30*calved),5,43)*(.30+.70*taper);
          // The ice ground rises just behind the water line and would fill a deep cut,
          // so the depth comes from towers standing forward of the slots.
          const out=(4+proud*stands-1.5*(1-stands)+2.2*(wave(s/4.1+9)-.5))*(.35+.65*taper);
          const over=ease(.56,.74,wave(s/13+21));
          const foot=out-4.5*over-calved*out*.85,mid=out-3.0*over-calved*out*.65,brow=out+1.8*over-calved*out*.2;
          plan.push({q,s,h,i,foot,mid,brow,slotted:1-stands});
        }
        for(let k=0;k<plan.length;k++){
          const {q,s,h,i,foot,mid,brow,slotted}=plan[k];
          let proudest=-9;
          for(let m=Math.max(0,k-5);m<=Math.min(plan.length-1,k+5);m++)proudest=Math.max(proudest,plan[m].brow);
          // Underwater toe, undercut notch at the waterline, then the broken face.
          const levels=[[-.7,foot-3.3],[2.6,foot-3.0],[3.9,foot+.6],[h*.22,foot+.3],[h*.42,mid],[h*.58,mid+.4],
                        [h*.73,brow],[h*.88,brow-.7],[h,brow-2.4]];
          const skin=levels.map(([y,o],l)=>{
            const jut=l<2?0:(hash(i*7.3+l*51.1)-.5)*2.8,lift=l>2&&l<8?(hash(i*3.7+l*17.9)-.5)*h*.08:0;
            const deep=l<2?.62:Math.max(ease(2.0,10.,proudest-o-jut),slotted*ease(.35,.9,slotted)*.9);
            return [q.x-q.lx*(o+jut),y+lift,q.z-q.lz*(o+jut),s,l===8?deep*.3:deep];
          });
          const set=Math.max(7,5-Math.min(foot,mid,brow));
          const back=[set,set+9,set+23].map((o,l)=>{
            const x=q.x+q.lx*o,z=q.z+q.lz*o,ground=elevation(x,z),f=o/(set+23);
            const y=l===2?ground-1:Math.max(ground+.35,h*(1-f)+ground*f+(hash(i*5.1+l*29.3)-.5)*5);
            return [x,y,z,s];
          });
          columns.push({skin,back});
          if((i-start)%4===0){
            const x=q.x+q.lx*3,z=q.z+q.lz*3,id=cell(x,z);if(!pillarCells.has(id))pillarCells.set(id,[]);
            const reach=Math.max(7,proudest+5);
            const solid={x,z,rx:8,rz:reach,co:q.tx,si:q.tz,y:-2,h:h+2.5,extent:Math.max(8,reach)};
            pillarCells.get(id).push(solid);pillars.push(solid);
          }
        }
        for(let k=3;k<plan.length-3;k++){
          const {q,s,h,i,brow}=plan[k];
          const seed=i*31.7+start*.13,yaw=Math.atan2(q.tz,q.tx);
          // Leaning slabs on the lip, tipped out over the water or back.
          if(k%4===0&&hash(seed+1.9)>.34&&h>12){
            const tall=5+13*Math.pow(hash(seed+2.7),1.5),lean=-.30+.44*hash(seed+3.3),side=(hash(seed+5.1)-.5)*.3;
            const o=brow-3.5-2*hash(seed+6.6),x=q.x-q.lx*o,z=q.z-q.lz*o;
            leaner(x,z,h-6-3*hash(seed+7.7),tall+6,2.4+3.2*hash(seed+8.2),1.8+2.4*hash(seed+9.4),
                   yaw+(hash(seed+10.1)-.5)*.6,-q.lx*lean+q.tx*side,-q.lz*lean+q.tz*side,s,seed);
          }
          // Standing ice on the ramp just behind the lip. Its foot is sunk well
          // under the ramp, and the ground shader carries the broken ice beyond.
          if(k%4===2&&hash(seed+57.8)>.40){
            const rs=seed+57.3,back=10+15*hash(rs+1.5),along=(hash(rs+2.5)-.5)*9;
            const x=q.x+q.lx*back+q.tx*along,z=q.z+q.lz*back+q.tz*along,ground=elevation(x,z);
            if(glacierDistance(x,z)>0&&ground>=3&&x<170){
              const f=clamp(back/(Math.max(7,5-Math.min(plan[k].foot,plan[k].brow))+23),0,1);
              const bed=Math.min(h*(1-f)+ground*f,h)-6,tall=(3.5+10*Math.pow(hash(rs+3.5),1.6))+5;
              const side=(hash(rs+4.5)-.5)*.55,fore=(hash(rs+6.5)-.6)*.45;
              leaner(x,z,bed,tall,2.2+3.8*hash(rs+7.5),1.6+2.6*hash(rs+8.5),
                     yaw+(hash(rs+9.5)-.5)*1.1,q.tx*side+q.lx*fore,q.tz*side+q.lz*fore,s,rs);
            }
          }
          // A slab that has fallen and stands tipped in the shallows.
          if(k%9===4&&hash(seed+11.3)>.40){
            const out=plan[k].foot+5+14*hash(seed+12.1),x=q.x-q.lx*out,z=q.z-q.lz*out;
            if(elevation(x,z)<-.6){
              const tall=3+8*hash(seed+13.7),a=hash(seed+14.9)*6.283;
              leaner(x,z,-1.6,tall,1.8+3.4*hash(seed+15.3),1.4+2.2*hash(seed+16.1),a,
                     Math.cos(a)*.55,Math.sin(a)*.55,s+200,seed+500);
            }
          }
          // Brash and small bergs crowd the water under the wall.
          for(let n=0;n<2;n++){
            const bs=seed+n*71.9;
            const far_=Math.pow(hash(bs+.9),2.3),out=plan[k].foot+1+62*far_,along=(hash(bs+1.7)-.5)*11;
            const x=q.x-q.lx*out+q.tx*along,z=q.z-q.lz*out+q.tz*along;
            if(elevation(x,z)<-.25&&hash(bs+2.2)>.38+.45*far_)rubble.push([x,z,1.2+4.2*Math.pow(hash(bs+3.8),3),hash(bs+4.6),hash(bs+5.4)]);
          }
        }
        for(let i=0;i+1<columns.length;i++){
          const a=columns[i],b=columns[i+1];
          for(let k=0;k<8;k++){tri(0,a.skin[k],b.skin[k],b.skin[k+1]);tri(0,a.skin[k],b.skin[k+1],a.skin[k+1]);}
          let low=a.skin[8],high=b.skin[8];
          for(let k=0;k<3;k++){tri(1,low,high,b.back[k]);tri(1,low,b.back[k],a.back[k]);low=a.back[k];high=b.back[k];}
        }
      }
      start=end+1;
    }
    const geometry=new THREE.BufferGeometry();
    geometry.setAttribute('position',new THREE.Float32BufferAttribute(position,3));
    geometry.setAttribute('wallRun',new THREE.Float32BufferAttribute(along,1));
    geometry.setAttribute('capW',new THREE.Float32BufferAttribute(top,1));
    geometry.setAttribute('hollow',new THREE.Float32BufferAttribute(shadowed,1));
    geometry.setAttribute('soft',new THREE.Float32BufferAttribute(rounded,3));
    geometry.computeBoundingSphere();
    const wall=new THREE.Mesh(geometry,new THREE.ShaderMaterial({side:THREE.DoubleSide,uniforms:{face:{value:glacierFace},sun:{value:sun}},
      vertexShader:`attribute float wallRun,capW,hollow;attribute vec3 soft;varying float vRun,vCap,vHollow;varying vec3 wp,vSoft;
        void main(){vSoft=soft;vRun=wallRun;vCap=capW;vHollow=hollow;wp=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
      fragmentShader:`uniform sampler2D face;uniform vec3 sun;varying float vRun,vCap,vHollow;varying vec3 wp,vSoft;
        ${mendIceGLSL}
        void main(){
          vec3 V=normalize(cameraPosition-wp),flatN=normalize(cross(dFdx(wp),dFdy(wp)));
          float px=length(fwidth(wp))+.001;
          if(vCap>.2&&vCap<.4){
            if(dot(flatN,V)<0.)flatN=-flatN;
            // Rounded by melt, then cupped and grooved.
            vec3 n=dot(vSoft,vSoft)>.04?normalize(mix(flatN,normalize(vSoft),.62)):flatN;
            float fade=1.-smoothstep(.5,2.,px);
            vec3 a1=mendNoiseD(vec2(vRun/2.1,wp.y/2.7)),a2=mendNoiseD(vec2(vRun/.66,wp.y/1.9)+9.);
            vec3 side=normalize(cross(vec3(0.,1.,0.),n)+vec3(.0001));
            n=normalize(n-(side*a1.y/2.1+vec3(0.,a1.z/2.7,0.))*.85*fade-side*a2.y/.66*.13*fade);
            float high_=clamp((vCap-.21)/.18,0.,1.);
            float toSun=smoothstep(-.40,.75,dot(n,sun)+.40*n.y-.12);
            vec3 ice=mix(vec3(.335,.465,.590),vec3(.715,.738,.752),toSun);
            // Thin edges and crests pass the light and turn blue green.
            float rim=pow(1.-clamp(abs(dot(n,V)),0.,1.),2.);
            ice=mix(ice,vec3(.290,.540,.690),rim*(.30+.40*high_));
            float vein=mendNoise(vec2(vRun/2.6+wp.y*.11,wp.y/13.));
            ice=mix(ice,vec3(.215,.480,.650),vHollow*smoothstep(.32,.62,vein));
            ice*=.88+.24*mendNoise(vec2(vRun/1.3+.9*a1.x,wp.y/9.));
            // Dirt lies in tilted, broken layers, and on the crest of old blocks.
            float bed=wp.y+.24*vRun+3.2*mendNoise(vec2(vRun/9.,wp.y/7.));
            float band=smoothstep(.57,.75,mendNoise(vec2(bed/1.5,vRun/37.)))*(1.-smoothstep(1.,2.8,px));
            ice=mix(ice,vec3(.305,.318,.320),band*.46);
            ice=mix(ice,vec3(.345,.345,.325),smoothstep(.64,.82,mendNoise(wp.xz/11.+vec2(wp.y/9.,3.)))*.34);
            ice*=mix(vec3(.60,.76,.90),vec3(1.),smoothstep(0.,.60,high_));
            ice*=mix(vec3(1.),vec3(.88,.88,.86),smoothstep(220.,330.,wp.x));
            gl_FragColor=vec4(mendHaze(ice,wp,V,sun),1.);
            return;
          }
          vec3 c;
          if(vCap<.5){
            c=mendCliff(face,vec2(vRun,wp.y),wp.y,1.,flatN,V,sun,1.,px);
          }else{
            // Weathered crown: white crust, rubble and narrow slots.
            vec3 g=mendNoiseD(wp.xz/2.7),g2=mendNoiseD(wp.xz/.8);
            float fade=1.-smoothstep(.4,1.6,px);
            vec3 m=normalize(flatN-vec3(g.y,0.,g.z)/2.7*(g.x>.5?-1.:1.)*1.3*fade-vec3(g2.y,0.,g2.z)*.12*fade);
            vec3 alb=vec3(.70,.77,.83)*(.80+.40*g.x);
            alb=mix(alb,vec3(.17,.148,.125),smoothstep(.62,.82,mendNoise(wp.xz/9.+3.))*.55);
            float slot=mendSlot(vRun,dot(wp.xz,vec2(.6,-.8)),6.1,px,.34);
            c=mix(mendLit(alb,m,sun,1.,1.)*vec3(1.20,1.45,1.70),vec3(.050,.190,.370),slot*.80);
          }
          // Daylight that reaches into a slot or under a roof has crossed ice and
          // comes out deep blue. Laid on after the haze, which holds blue back.
          vec3 shown=mendHaze(pow(max(c,vec3(0.)),vec3(1./2.2)),wp,V,sun);
          // Fins and recesses several metres wide, and a few deep blue clefts,
          // so the wall still reads as broken from across the lake.
          if(vCap<.5){
            // Standing faces are denser and bluer than the frosted ramp above.
            shown*=mix(vec3(1.),vec3(.82,.90,.96),smoothstep(.55,.15,abs(flatN.y))*smoothstep(1.5,6.,wp.y));
            float sway=mendNoise(vec2(vRun/23.,wp.y/17.))*7.+mendNoise(vec2(vRun/5.,wp.y/6.))*1.6;
            float fin=mendNoise(vec2((vRun+sway)/6.4,wp.y/44.+3.));
            float recess=smoothstep(.56,.40,fin),proudest=smoothstep(.62,.80,fin);
            shown*=mix(vec3(1.),vec3(.70,.82,.93),recess*.80);
            shown+=vec3(.070,.064,.052)*proudest*(1.-shown.b*.55);
            float seam_=mendNoise(vec2((vRun+sway*1.7+wp.y*.22)/10.5,wp.y/70.+11.));
            float cleft=(1.-smoothstep(.030,.075+px*.012,abs(seam_-.5)))*smoothstep(.30,.55,mendNoise(vec2(vRun/19.,wp.y/12.)+5.));
            shown=mix(shown,mix(vec3(.270,.500,.650),vec3(.135,.300,.430),mendNoise(vec2(vRun/3.,wp.y/5.))),cleft*.85);
          }
          float broken=mendNoise(vec2(vRun/2.3,wp.y/7.))-.5;
          float inHole=smoothstep(.10,.85,vHollow+.45*broken);
          vec3 deep=mix(vec3(.27,.49,.63),vec3(.105,.235,.350),smoothstep(.55,1.,vHollow+.3*broken));
          shown=mix(shown,deep,inHole*.90);
          gl_FragColor=vec4(shown,1.);
        }`}));
    wall.userData.terrainCaster=true;wall.name='Calving front';scene.add(wall);
    if(rubble.length){
      const chunk=new THREE.IcosahedronGeometry(1,0),at=chunk.attributes.position;
      for(let i=0;i<at.count;i++){
        const x=at.getX(i),y=at.getY(i),z=at.getZ(i),k=.62+.76*hash(x*13.1+y*7.7+z*3.3);
        at.setXYZ(i,x*k,y*k*(y>0?1:.6),z*k);
      }
      chunk.computeVertexNormals();
      const brash=new THREE.InstancedMesh(chunk,driftMaterial,rubble.length),obj=new THREE.Object3D();
      rubble.forEach(([x,z,r,a,b],i)=>{
        obj.position.set(x,.18-r*.10,z);obj.rotation.set((a-.5)*.7,b*6.283,(b-.5)*.7);
        obj.scale.set(r*(.8+.6*a),r*(.42+.42*b),r*(.8+.6*(1-a)));obj.updateMatrix();brash.setMatrixAt(i,obj.matrix);
      });
      brash.computeBoundingSphere();brash.name='Calved rubble';scene.add(brash);
    }
  }

  // Use photogrammetric rock scans along positive-relief bedrock features extracted from the stereo survey.
  // The near and distant forms of each stone share the same root, silhouette axis, and collision surface.
  const ledges=new Map();
  let updateLedges=()=>{};
  if(window.talusScans?.length&&survey.outcrops){
    const source=unpack(survey.outcrops);
    const locKey=(x,z)=>Math.floor(x/96)*8192+Math.floor(z/96);
    const scanTexture=(url,asColor=false)=>{
      const t=map(url);
      t.flipY=false;if(asColor)t.colorSpace=THREE.SRGBColorSpace;return t;
    };
    const stoneMat=new THREE.MeshStandardMaterial({map:scanTexture('talus-colour.webp',true),normalMap:scanTexture('talus-normal.webp'),normalScale:new THREE.Vector2(.83,.83),roughness:.87});
    // The scanned scree is rusty; Mendenhall schist and granite are grey.
    stoneMat.onBeforeCompile=shader=>{shader.fragmentShader=shader.fragmentShader.replace('#include <map_fragment>',
      '#include <map_fragment>\ndiffuseColor.rgb=mix(diffuseColor.rgb,vec3(dot(diffuseColor.rgb,vec3(.30,.56,.14)))*vec3(.96,1.,1.05),.82);');};
    stoneMat.customProgramCacheKey=()=>'mendenhall-grey-scree';
    const bytes=(s,Type)=>new Type(Uint8Array.from(atob(s),c=>c.charCodeAt(0)).buffer);
    const batches=window.talusScans.map((scan,v)=>scan.map((level,k)=>{
      const g=new THREE.BufferGeometry();
      const p=Float32Array.from(bytes(level[0],Int16Array),s=>s/27000);
      g.setAttribute('position',new THREE.BufferAttribute(p,3));g.setAttribute('normal',new THREE.BufferAttribute(bytes(level[1],Int8Array),3,true));
      g.setAttribute('uv',new THREE.BufferAttribute(bytes(level[2],Uint16Array),2,true));g.setIndex(new THREE.BufferAttribute(bytes(level[3],Uint16Array),1));
      g.computeBoundingBox();
      const m=new THREE.InstancedMesh(g,stoneMat,k?285:64);
      m.name='West ridge bedrock '+v+'/'+k;m.count=0;m.frustumCulled=false;
      m.instanceMatrix.setUsage(THREE.DynamicDrawUsage);scene.add(m);return m;
    }));
    const transform=new THREE.Object3D(),up=new THREE.Vector3(0,1,0),normal=new THREE.Vector3(),tint=new THREE.Color();
    for(let k=0;k<source.length;k+=5){
      // Seen from a low pass a thin slab reads as a pasted disc: give each body
      // and bed its foot in the ground.
      const x=source[k],z=source[k+1],s=source[k+2]*.1,turn=source[k+3]/600,flatten=Math.max(.72,source[k+4]*.01);
      const y=elevation(x,z),v=(k*17)%batches.length;
      normal.set(elevation(x-3,z)-elevation(x+3,z),6,elevation(x,z-3)-elevation(x,z+3)).normalize();
      const rise=s*flatten*batches[v][0].geometry.boundingBox.max.y;
      transform.position.set(x,y-.36*rise,z);transform.quaternion.setFromUnitVectors(up,normal);transform.rotateY(-turn);
      transform.scale.set(s*(.94+((k*7)%17)*.022),s*flatten,s*.61);transform.updateMatrix();
      const r={x,y,z,s,rise,v,matrix:transform.matrix.clone()};
      const key=locKey(x,z);if(!ledges.has(key))ledges.set(key,[]);ledges.get(key).push(r);
    }
    const last=new THREE.Vector3(Infinity,Infinity,Infinity);
    updateLedges=player=>{
      if(!player||last.distanceToSquared(player)<121)return;last.copy(player);
      for(const pair of batches)for(const m of pair)m.count=0;
      const gx=Math.floor(player.x/96),gz=Math.floor(player.z/96);
      for(let ring=0;ring<9;ring++)for(let j=-ring;j<=ring;j++)for(let i=-ring;i<=ring;i++){
        if(Math.max(Math.abs(i),Math.abs(j))!==ring)continue;
        for(const r of ledges.get((gx+i)*8192+gz+j)||[]){
          const d2=(r.x-player.x)**2+(r.y-player.y)**2+(r.z-player.z)**2;
          if(d2>(100+Math.min(r.s*72,610))**2)continue;
          const m=batches[r.v][d2<(20+r.s*16)**2?0:1];if(m.count>=m.instanceMatrix.count)continue;
          const mottle=1.+.009*((Math.abs(r.x+r.z))%22);
          tint.setRGB(1.12*mottle,1.16*mottle,1.20*mottle);m.setColorAt(m.count,tint);m.setMatrixAt(m.count++,r.matrix);
        }
      }
      for(const pair of batches)for(const m of pair){m.instanceMatrix.needsUpdate=true;if(m.instanceColor)m.instanceColor.needsUpdate=true;}
    };
  }

  // Quantized, draped meshes reconstruct landforms in the southeast coves.
  // The small clasts share spatial batches with separate viewing distances.
  const beachTriangles=new Map(),beachMeshes=[];
  const beachCell=(x,z)=>Math.floor(x/12)*2048+Math.floor(z/12);
  const beachMaterial=new THREE.ShaderMaterial({
    uniforms:{atlas:{value:shoreAtlas},sun:{value:sun}},
    vertexShader:`attribute vec3 stoneData;varying vec3 wp,nv,sd;
      void main(){wp=position;nv=normal;sd=stoneData;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
    fragmentShader:`uniform bool linearOutput;uniform sampler2D atlas;uniform vec3 sun;varying vec3 wp,nv,sd;
      vec3 capture(vec2 uv,vec2 q){return texture2D(atlas,(q+.008+.984*fract(uv))*.5).rgb;}
      void main(){
        vec3 N=normalize(nv);
        vec2 q=vec2(step(.5,sd.y),1.);
        vec2 floorUV=mat2(.84,.54,-.54,.84)*wp.xz;
        float face=1.-smoothstep(.37,.87,N.y);
        vec2 fractureUV=vec2(dot(wp.xz,vec2(.79,.61)),wp.y-.08*wp.x+.042*wp.z);
        vec3 top=capture(floorUV*vec2(.31,.43),q);
        vec3 side=capture(fractureUV*.41+vec2(.32,.71),q);
        vec3 mineral=mix(top,side,face);
        float variation=dot(capture(floorUV*.111+.74,q),vec3(.24,.59,.17));
        mineral*=.83+.37*variation;
        // The darkest edge is at the stone/ground contact; wetting follows
        // absolute lake height, never a repeating texture or an object's UV.
        vec2 auv=clamp((wp.xz-vec2(-64.,1330.))/640.,0.,1.);
        float wet=texture2D(atlas,vec2(.5+.5*auv.x,.5*(1.-auv.y))).b*(1.-smoothstep(.55,2.3,wp.y));
        mineral*=1.-.26*wet;
        vec3 V=normalize(cameraPosition-wp),H=normalize(V+sun);
        float beam=max(0.,dot(N,sun));
        vec3 rock=mineral*(vec3(.53,.65,.77)*(.72+.28*max(0.,N.y))+vec3(.73,.54,.32)*sqrt(beam))*sd.x;
        rock+=vec3(.16,.16,.15)*(.10+.90*wet)*pow(max(0.,dot(N,H)),22.+wet*28.)*beam;
        float haze=1.-exp(-length(cameraPosition-wp)*.000075);
        gl_FragColor=vec4(mix(rock,vec3(.62,.70,.75),haze),1.);
        if(linearOutput){vec3 c=max(gl_FragColor.rgb,vec3(0.));gl_FragColor.rgb=mix(c/12.92,pow((c+.055)/1.055,vec3(2.4)),step(vec3(.04045),c));}
      }`
  });
  beachMaterial.uniforms.linearOutput={value:false};
  const perchStone=beachMaterial.clone();
  perchStone.uniforms={...beachMaterial.uniforms,linearOutput:{value:false}};
  perchStone.vertexShader=`attribute vec3 color;varying vec3 wp,nv,sd;
    void main(){wp=(modelMatrix*vec4(position,1.)).xyz;nv=normalize(mat3(modelMatrix)*normal);sd=vec3(.93+.11*color.r,0.,1.);
      gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`;
  function localPerchStone(site){
    return site.x>-15&&site.x<335&&site.z>1360&&site.z<1770?perchStone:null;
  }

  new THREE.FileLoader().setResponseType('arraybuffer').load('mendenhall-stones.bin',buffer=>{
    const stream=new DataView(buffer);
    if(stream.getUint32(0,false)!==0x4d534831)return;
    let offset=8;
    for(let group=0;group<stream.getUint32(4,true);group++){
      const vertexCount=stream.getUint32(offset,true),indexCount=stream.getUint32(offset+4,true),loose=stream.getUint8(offset+8);offset+=12;
      const positions=new Float32Array(vertexCount*3),normals=new Int8Array(vertexCount*3),details=new Float32Array(vertexCount*3);
      for(let v=0;v<vertexCount;v++,offset+=12){
        const k=v*3;positions[k]=185+stream.getInt16(offset,true)/64;positions[k+1]=stream.getInt16(offset+2,true)/64;positions[k+2]=1610+stream.getInt16(offset+4,true)/64;
        const x=positions[k],z=positions[k+2];
        if(window.mendenhallCoveGround&&x>-170&&x<332&&z>1426&&z<1733){
          // These older inferred features were draped over 5 m ground triangles.
          // Carry their soles onto the half-metre lidar shore. The aligned
          // exposures at this point are flatter than the previous reconstruction.
          const ix=Math.floor(x/5)*5,iz=Math.floor(z/5)*5,u=(x-ix)/5,t=(z-iz)/5;
          const old=u+t<1?surveyElevation(ix,iz)*(1-u-t)+surveyElevation(ix+5,iz)*u+surveyElevation(ix,iz+5)*t:
            surveyElevation(ix+5,iz+5)*(u+t-1)+surveyElevation(ix,iz+5)*(1-u)+surveyElevation(ix+5,iz)*(1-t);
          const rockType=stream.getUint8(offset+11);
          let rise=positions[k+1]-old;
          if(rockType===0&&x>=169&&x<=197&&z>=1530&&z<=1551){
            const groove=(.5+.5*Math.cos(x*1.13-z*.72));
            rise*=.23+.25*groove;
          }
          positions[k+1]=elevation(x,z)+rise;
        }
        for(let axis=0;axis<3;axis++)normals[k+axis]=stream.getInt8(offset+6+axis);
        details[k]=stream.getUint8(offset+9)/213;details[k+1]=stream.getUint8(offset+10);details[k+2]=stream.getUint8(offset+11);
      }
      const indices=new Uint16Array(buffer,offset,indexCount);offset+=indexCount*2;
      const geo=new THREE.BufferGeometry();geo.setAttribute('position',new THREE.BufferAttribute(positions,3));geo.setAttribute('normal',new THREE.BufferAttribute(normals,3,true));
      geo.setAttribute('stoneData',new THREE.BufferAttribute(details,3));geo.setIndex(new THREE.BufferAttribute(indices,1));geo.computeBoundingSphere();
      const mesh=new THREE.Mesh(geo,beachMaterial);mesh.name=loose?'Mendenhall loose shore cobbles':'Mendenhall jointed blocks and polished beds';
      mesh.onBeforeRender=(renderer,scene,camera)=>{beachMaterial.uniforms.linearOutput.value=!!camera.userData.lakeReflection;};
      scene.add(mesh);beachMeshes.push({mesh,range:geo.boundingSphere.radius+(loose?145:750)});
      // Index the real upward-facing landform triangles for low passes and
      // perching. Paw-sized clasts stay inside normal ground clearance.
      if(loose)continue;
      for(let k=0;k<indexCount;k+=3){
        const a=indices[k]*3,b=indices[k+1]*3,c=indices[k+2]*3;
        const ax=positions[a],az=positions[a+2],bx=positions[b],bz=positions[b+2],cx=positions[c],cz=positions[c+2];
        const det=(bz-cz)*(ax-cx)+(cx-bx)*(az-cz);if(det>=-.000001)continue;
        const tri=[ax,az,positions[a+1],bx,bz,positions[b+1],cx,cz,positions[c+1],1/det];
        for(let ix=Math.floor(Math.min(ax,bx,cx)/12);ix<=Math.floor(Math.max(ax,bx,cx)/12);ix++)
          for(let iz=Math.floor(Math.min(az,bz,cz)/12);iz<=Math.floor(Math.max(az,bz,cz)/12);iz++){
            const key=ix*2048+iz;if(!beachTriangles.has(key))beachTriangles.set(key,[]);beachTriangles.get(key).push(tri);
          }
      }
    }
  });
  function shoreClearance(x,z,y){
    for(const [ax,az,ay,bx,bz,by,cx,cz,cy,inv] of beachTriangles.get(beachCell(x,z))||[]){
      const a=((bz-cz)*(x-cx)+(cx-bx)*(z-cz))*inv,b=((cz-az)*(x-cx)+(ax-cx)*(z-cz))*inv;
      if(a>=0&&b>=0&&a+b<=1)y=Math.max(y,a*ay+b*by+(1-a-b)*cy);
    }
    return y;
  }
  function updateShore(player){
    if(!player)return;
    for(const {mesh,range} of beachMeshes)mesh.visible=mesh.geometry.boundingSphere.center.distanceToSquared(player)<range*range;
  }

  function clearance(x,z,altitude){
    let y=Math.max(steepCreek.waterAt(x,z),steepCreek.structureHeight(x,z,altitude),shoreClearance(x,z,height(x,z)));
    const gridX=Math.floor(x/96),gridZ=Math.floor(z/96);
    for(let j=-1;j<=1;j++)for(let i=-1;i<=1;i++)for(const stone of ledges.get((gridX+i)*8192+gridZ+j)||[]){
      const r=((x-stone.x)**2+(z-stone.z)**2)/((stone.s*.55)**2);
      if(r<1)y=Math.max(y,stone.y+stone.rise*.72*Math.sqrt(1-r));
    }
    for(let j=-1;j<=1;j++)for(let i=-1;i<=1;i++)for(const t of (cells.get(cell(x+i*48,z+j*48))||[])){
      const f=Math.hypot(x-t.x,z-t.z)/(t.width*.5);if(f<1)y=Math.max(y,t.y+t.height*(1-.73*f*f));
    }
    if(y<10&&z<140&&z>-1300&&x>-560&&x<350)for(const b of bergs){
      const dx=x-b.x,dz=z-b.z;if(Math.max(Math.abs(dx),Math.abs(dz))>20)continue;
      const c=Math.cos(b.yaw),s=Math.sin(b.yaw),u=(c*dx-s*dz)/b.rx,v=(s*dx+c*dz)/b.rz;
      if(Math.abs(u)>1.1||Math.abs(v)>1.1)continue;
      for(const [a,h,k] of iceCaps[b.type]){
        const denominator=(h[2]-k[2])*(a[0]-k[0])+(k[0]-h[0])*(a[2]-k[2]);
        if(Math.abs(denominator)<.0001)continue;
        const w=((h[2]-k[2])*(u-k[0])+(k[0]-h[0])*(v-k[2]))/denominator;
        const q=((k[2]-a[2])*(u-k[0])+(a[0]-k[0])*(v-k[2]))/denominator;
        if(w>=0&&q>=0&&w+q<=1)y=Math.max(y,b.ry*(w*a[1]+q*h[1]+(1-w-q)*k[1]-.26));
      }
    }
    if(x>-800&&x<1400&&z<-450&&z>-2600)for(let j=-1;j<=1;j++)for(let i=-1;i<=1;i++)for(const b of (pillarCells.get(cell(x+i*48,z+j*48))||[])){
      const dx=x-b.x,dz=z-b.z,f=Math.hypot((dx*b.co+dz*b.si)/b.rx,(-dx*b.si+dz*b.co)/b.rz);
      if(f<1.12)y=Math.max(y,b.y+b.h*clamp((1.12-f)*2.8,0,1.07));
    }
    return y;
  }
  const clock={value:0};
  const updateSteepCreek=steepCreek.add(THREE,scene,{texture:map,clock,sky:skyMap,sun});
  // The measured Nugget Creek bed splits over rock shelves and empties into the lake.
  const measuredCourse=landmarkTerrain?.watercourse;
  const scouredBed=measuredCourse?landmarkTerrain.surfacePatch(638,704,194,nativeElevation):null;
  const fallGround=scouredBed?(x,z)=>scouredBed(x,z)??elevation(x,z):elevation;
  const waterfalls=window.makeWaterfallSystem(THREE,scene,{clock,ground:fallGround,level:lake.position.y,sun,texture:map,sky:skyMap,streamSurvey:measuredCourse?{map:map('alaska-nugget-current.webp'),bounds:new THREE.Vector4(448,572,656,360)}:null});
  // Stations run from upper Nugget Creek to its broad outlet. Interpolate
  // the measured active width at each modeled cross-section on the spline.
  function observedWidth(x){
    let i=0;
    while(i+2<measuredCourse.length&&x<measuredCourse[i+1][0])i++;
    const a=measuredCourse[i],b=measuredCourse[i+1],f=clamp((a[0]-x)/(a[0]-b[0]),0,1);
    return a[2]+f*(b[2]-a[2]);
  }
  waterfalls.chute('Nugget Falls',flow,measuredCourse?24:15,{pool:true,poolLevel:lake.position.y,
    widthAt:measuredCourse?observedWidth:null});
  waterfalls.couple(lake);
  // Approach the two steps from the lake, across the outwash fan. The
  // upper creek is inland and behind the visitor-facing side of the falls.
  const sprayPass={x:271,z:714,y:Math.max(39,clearance(271,714)+31),yaw:-1.34};
  const lakeLaunch={x:-269,z:-568,y:71,yaw:-.32},shoreLaunch={x:473,z:927,y:height(473,927)+8,yaw:.27},ridge={x:-860,z:-1890,y:elevation(-860,-1890)+100,yaw:-2.73};
  scene.traverse(mesh=>{
    const material=mesh.material;
    if(!material?.isShaderMaterial || mesh===lake)return;
    if(!material.uniforms.linearOutput){
      material.uniforms.linearOutput={value:false};
      const code=material.fragmentShader, end=code.lastIndexOf('}');
      material.fragmentShader='uniform bool linearOutput;\n'+code.slice(0,end)+`
        if(linearOutput){
          vec3 c=max(gl_FragColor.rgb,vec3(0.));
          gl_FragColor.rgb=mix(c/12.92,pow((c+.055)/1.055,vec3(2.4)),step(vec3(.04045),c));
        }
      }`;
    }
    mesh.onBeforeRender=(renderer,scene,camera)=>{material.uniforms.linearOutput.value=!!camera.userData.lakeReflection;};
  });
  const sunMask=map('alaska-tree-light.webp');
  let landformMesh=null;
  if(landmarkTerrain&&landmarkGroundMaterials.size){
    const reference=landmarkGroundMaterials.values().next().value;
    landformMesh=landmarkTerrain.add(THREE,scene,reference,nativeElevation,map);
    for(const source of landmarkGroundMaterials)landmarkTerrain.maskOriginal(source);
  }
  function channelWater(x,z){
    const tributary=steepCreek.waterAt(x,z);if(Number.isFinite(tributary))return tributary;
    // Use the rendered banks to keep perch stones and dry-land wildlife out
    // of the active historical flow. The surveyed rock islands stay in the bed.
    if(!measuredCourse||!waterfalls.inChute(x,z,0))return -Infinity;
    return Math.max(lake.position.y,fallGround(x,z)+.10);
  }
  const canopyGeodata=scene.userData.geodata?.canopy;
  if(canopyGeodata){
    canopyGeodata.stats.stockTrees=trees.length;
    const withinLake=(x,z)=>{
      let state=false;
      for(let i=0,j=shore.length-1;i<shore.length;j=i++){
        const a=shore[i],b=shore[j];
        if((a.z>z)!==(b.z>z)&&x<a.x+(b.x-a.x)*(z-a.z)/(b.z-a.z))state=!state;
      }
      return state;
    };
    canopyGeodata.apply(elevation,(x,z,y)=>{
      if(Math.max(Math.abs(x),Math.abs(z))>6890||!Number.isFinite(y)||y<2.1||y>610||withinLake(x,z)||glacierDistance(x,z)>0||
         steepCreek.contains(x,z)||landmarkTerrain?.canopyObserved?.(x,z)||waterfalls?.inChute?.(x,z,5)||Number.isFinite(channelWater(x,z)))return false;
      if(Math.hypot(elevation(x+3,z)-elevation(x-3,z),elevation(x,z+3)-elevation(x,z-3))/6>.92)return false;
      for(let i=-1;i<=1;i++)for(let j=-1;j<=1;j++)for(const t of cells.get(cell(x+i*48,z+j*48))??[]){
        if(Math.hypot(t.x-x,t.z-z)<Math.max(5.8,t.width*.71))return false;
      }
      return true;
    },t=>{
      t.conifer=true;t.photoTint=sceneGeodata?.tint(t.x,t.z);firTrees.push(t);trees.push(t);
      const id=cell(t.x,t.z);if(!cells.has(id))cells.set(id,[]);cells.get(id).push(t);return true;
    });
  }
  return {landformMesh,steepCreek,blocksInfillTree:steepCreek.contains,blockVegetationAt:steepCreek.managed,openRoadAt:steepCreek.isPaved,region:"alaska",glacierDistance,onGlacierMargin,channelWater,bankDepositMap,localPerchStone,windTerrainHeight,treeGrid:{cells,size:48,cell},waterfalls,forestLightSpan:14400,elevation,clearance,height,trees,firTrees,sunMask,sunDirection:sun,skyTexture:skyMap,cloudDensityMap:'alaska-cirrus-density.webp',waterLevel:0,lakeLevel:0,lakePolygon:shore,altitudeOffset:18,spawn:lakeLaunch,
    launches:{lake:lakeLaunch,ridge,shore:shoreLaunch,spruce:{x:173,y:26,z:1630,yaw:.38,lookDown:12},spray:sprayPass,spur:{x:612,y:68.4704,z:977,yaw:-.08159},alpine:{x:-2900,z:-2010,y:elevation(-2900,-2010)+58,yaw:-.28}},bounds:{minX:-6890,maxX:6890,minZ:-6890,maxZ:6890},
    landmarks:[steepCreek.landmark,{name:'West alpine crest',x:-2900,z:-2010},{name:'Upper crevasse field',x:1500,z:-4130},{name:'Blue Ice Passage',x:-116,z:-1010},{name:'Nugget Falls beach',x:473,z:927},{name:'Medial moraine',x:632,z:-2450},{name:'Mendenhall Glacier',x:40,z:-1400},{name:'Nugget Falls',x:518,z:658},{name:'Mendenhall Lake',x:-700,z:680},{name:'West Glacier Ridge',x:-860,z:-1890}],
    update(dt,time,player){updateSteepCreek(player);updateTerrainLOD(player);updateLedges(player);updateShore(player);clock.value=time;lake.material.uniforms.time.value=time*.72;}
  };
};
