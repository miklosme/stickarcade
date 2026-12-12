// The Stage and spinning debris share a surface shader and the same lights as the Cast.
// Texture selection is static for WebGL 2. Only the UV transform varies within the atlas.
import { MAX_GLOW_LIGHTS, SUN, SUN_TURN, SUN_FLAT, PAINTED, TREE_SHADE } from './light';
import { stageNames, surfaceAtlas, surfaceRegion } from './stage';

// Relief contrast, light through thin edges, distance behind the play plane in game px.
// The recession compresses parallax depth so a bright aura can still light the barn.
const response = {
  cypresses: [0.35, 0.18, 220],
  tower: [0.58, 0.24, 164],
  wheel: [1, 0, 156],
  hedge: [0.52, 0.18, 128],
  barn: [0.73, 0.36, 90],
  trees: [0.92, 1, 64],
  bushes: [1, 0.84, 36],
  ground: [0.94, 0.46, 22],
} satisfies Record<keyof typeof surfaceAtlas.origins, number[]>;

export function surfaceShader(firstStage: number, artPages: number[], shadow: string) {
  const page = (name: string) => firstStage + stageNames.indexOf(name);
  const pages = [...stageNames.map(page), ...artPages];
  const wheel = page('wheel'),
    sky = page('sky');
  const indices = Object.keys(response) as (keyof typeof response)[];
  const f = (v: number) => v.toFixed(7);
  const regions = indices.map((name) => {
    const { x, y, w, h } = surfaceRegion(name);
    const uv = [x / surfaceAtlas.w, 1 - (y + h) / surfaceAtlas.h, w / surfaceAtlas.w, h / surfaceAtlas.h];
    return `if(abs(page-${page(name)}.)<.5){
      region=vec4(${uv.map(f)});
      surface=vec3(${response[name].map(f)});
    }`;
  });
  const vertexShader = `
attribute float page;
attribute vec4 tint;
varying vec2 texcoord, normalUv, screen;
varying float texpage;
varying vec4 color;
varying vec3 surface;
void main(){
  vec4 region=vec4(0.,0.,1.,1.);
  surface=vec3(1.,0.,16.);
  ${regions.join('\n')}
  normalUv=region.xy+uv*region.zw;
  texcoord=uv; texpage=page; color=tint; screen=position.xy;
  gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
}`;
  if (pages.length + 1 + artPages.length > 16) throw Error('Too many surface samplers');
  const fragmentShader = `
uniform sampler2D colourMap[${pages.length}];
uniform sampler2D normalMap[${1 + artPages.length}];
uniform vec2 sun;
uniform vec4 bushShade;
uniform int lightCount;
uniform vec3 lights[${MAX_GLOW_LIGHTS}];
uniform vec3 radiance[${MAX_GLOW_LIGHTS}];
varying vec2 texcoord, normalUv, screen;
varying float texpage;
varying vec4 color;
varying vec3 surface;
vec4 page(float p,vec2 at,float bias){
  ${pages.map((p, i) => `if(abs(p-${p}.)<.5) return texture2D(colourMap[${i}],at,bias);`).join('\n')}
  return vec4(0.);
}
${shadow}
void main(){
  bool wheel=abs(texpage-${wheel}.)<.5;
  bool plank=texpage>${firstStage + stageNames.length - 0.5};
  vec4 paint=page(texpage,texcoord,plank?-.85:0.);
  if(abs(texpage-${sky}.)<.5){ // Cool zenith, warmer air around the sun. Keep the horizon hazy.
    float r=length(screen-sun);
    float haze=smoothstep(-30.,365.,screen.y);
    float gold=1.-smoothstep(20.,320.,r);
    vec3 sky=mix(vec3(.06,.43,.80),vec3(.99,.9,.69),haze);
    sky+=vec3(.06,.38,.43)*haze*(1.-haze);
    sky=mix(sky,vec3(1.,.68,.22),gold*.90);
    sky+=vec3(.45,.32,.25)*gold*(1.-gold);
    paint.rgb=mix(paint.rgb,sky,.87*smoothstep(22.,64.,r));
    gl_FragColor=paint; return; }
  // Take derivatives before skipping transparent fragments. +Y is up in lighting space.
  vec2 right=normalize(vec2(dFdx(texcoord.x),dFdy(texcoord.x)));
  vec2 down=-normalize(vec2(dFdx(texcoord.y),dFdy(texcoord.y)));
  float shadow=coverage();
  if(paint.a<.002) discard;
  vec3 field;
  ${artPages.map((p, i) => `if(abs(texpage-${p}.)<.5) field=texture2D(normalMap[${i + 1}],normalUv).rgb; else`).join('\n')}
  field=texture2D(normalMap[0],normalUv).rgb;
  vec2 tilt=(field.rg*255.-128.)/127.;
  vec3 n=normalize(vec3(tilt.x*right+tilt.y*down,sqrt(max(.01,1.-dot(tilt,tilt)))));
  vec2 delta=vec2(sun.x-screen.x,screen.y-sun.y);
  float distanceToSun=length(delta);
  vec2 toward=delta/max(distanceToSun,${SUN.disc}.);
  vec3 key=normalize(mix(vec3(${PAINTED}),vec3(toward.x*${f(SUN_FLAT)},max(toward.y,.25)*${f(SUN_FLAT)},${PAINTED[2]}),${SUN_TURN}));
  vec3 tint=shadowTint;
  if(abs(texpage-${page('bushes')}.)<.5){
    vec2 uv=screen*bushShade.xy+bushShade.zw;
    shadow=.94*textureLod(colourMap[${stageNames.indexOf('trees')}],uv,4.).a;
    tint=vec3(${TREE_SHADE.tint});
  }
  float sunlit=1.-shadow;
  float facing=dot(n,key);
  float crest=smoothstep(.42,.93,facing);
  vec3 warm=vec3(1.,.68,.22);
  vec3 c=paint.rgb;
  if(wheel||plank){
    // A rotating bevel and a separate, tighter reflection on the polished cap.
    float gloss=wheel?field.b:0.;
    float edge=dot(n.xy,normalize(key.xy));
    c*=vec3(.86,.78,.85)-vec3(.44,.34,.15)*max(-edge,0.);
    c+=(1.-c)*warm*(.22+c)*max(edge,0.)*(plank?1.42:.91+gloss);
    float h=max(0.,dot(n,normalize(key+vec3(0.,0.,1.))));
    c+=(1.-c)*warm*pow(h,10.+26.*gloss)*gloss*gloss*2.7;
  }else{
    // Remove part of the directional light already present in the painting before
    // relighting. Preserve painted crevice occlusion and distance haze.
    float baked=dot(n,vec3(${PAINTED}));
    // Make the turn from cool skylight to warm direct light span the whole form.
    float lit=smoothstep(.04,.86,facing-.22*(baked-.28));
    vec3 fill=c*vec3(.60,.59,.78)+vec3(.018,.021,.069);
    vec3 direct=c*vec3(1.09,.98,.74)+(1.-c)*warm*(.2+.49*crest);
    // The broken soil faces mostly away from the sky. Leave its deep cracks in shade.
    float soil=abs(texpage-${page('ground')}.)<.5?smoothstep(393.,423.,screen.y):0.;
    c=mix(c,mix(fill,direct,lit),surface.x*(1.-.52*soil));
    // Transmitted sunlight around the scallops and through the fine grass blades.
    float back=1.-smoothstep(15.,360.,distanceToSun);
    float rim=max(dot(n.xy,toward),0.)*back;
    c+=(1.-c)*vec3(1.,.74,.24)*field.b*surface.y*(.85*crest+2.35*rim)*sunlit;
    c*=mix(vec3(1.),tint,shadow);
  }
  // A local light still reaches a surface in the shade. Its direction is evaluated
  // separately for each leaf or board, including the near-vertical face of the soil.
  vec3 bounce=vec3(0.);
  for(int i=0;i<${MAX_GLOW_LIGHTS};i++){
    if(i>=lightCount) break;
    vec3 l=lights[i];
    vec3 ray=vec3(l.x-screen.x,screen.y-l.y,surface.z);
    float d2=dot(ray,ray);
    float rr=d2/(l.z*l.z);
    float reach=(1.-smoothstep(2.,5.,rr))/(1.+3.*rr);
    float face=dot(n,ray*inversesqrt(d2));
    float wrap=smoothstep(-.32,.92,face);
    bounce+=radiance[i]*reach*(.24+2.75*wrap+1.25*wrap*(1.-n.z));
  }
  c+=(1.-c)*surface.x*bounce/(.94+bounce);
  gl_FragColor=vec4(c,paint.a)*color;
}`;
  return { vertexShader, fragmentShader };
}
