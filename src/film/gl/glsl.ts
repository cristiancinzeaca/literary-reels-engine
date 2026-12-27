/** GLSL shared by every set. Coordinates are design pixels (1080x1920, y down) unless noted. */
export const HEADER = /* glsl */ `#version 300 es
precision highp float;
precision highp int;
uniform vec2 uRes;
uniform float uT;
uniform float uDur;
uniform float uSeed;
uniform float uMask;
uniform float uPress;
uniform sampler2D uText;
uniform sampler2D uSoft;
uniform sampler2D uWide;
uniform sampler2D uAux;
uniform sampler2D uPre;
uniform sampler2D uNoise;
out vec4 fragColor;
#define PI 3.14159265359
#define TAU 6.28318530718
#define sat(x) clamp(x,0.,1.)

uvec3 pcg3(uvec3 v){v=v*1664525u+1013904223u;v.x+=v.y*v.z;v.y+=v.z*v.x;v.z+=v.x*v.y;v^=v>>16u;v.x+=v.y*v.z;v.y+=v.z*v.x;v.z+=v.x*v.y;return v;}
vec3 hash3(vec2 p){ivec2 i=ivec2(floor(p));return vec3(pcg3(uvec3(uint(i.x+32768),uint(i.y+32768),uint(uSeed)+7u)))/4294967295.;}
vec3 hash33(vec3 p){ivec3 i=ivec3(floor(p));return vec3(pcg3(uvec3(uint(i.x+32768),uint(i.y+32768),uint(i.z+32768)+uint(uSeed)*977u)))/4294967295.;}
float hash(vec2 p){return hash3(p).x;}
float hash1(float n){return hash3(vec2(n,n*1.7+3.)).y;}
/* value noise from the shared 256px texture: one fetch per octave */
float vn(vec2 p){vec2 i=floor(p),f=p-i;f=f*f*(3.-2.*f);return textureLod(uNoise,(i+f+.5)/256.,0.).r;}
vec2 vn2(vec2 p){vec2 i=floor(p),f=p-i;f=f*f*(3.-2.*f);return textureLod(uNoise,(i+f+.5)/256.,0.).rg;}
const mat2 ROT=mat2(.8,.6,-.6,.8);
float fbm(vec2 p){float a=.5,s=0.;for(int i=0;i<5;i++){s+=a*vn(p);p=ROT*p*2.02+17.3;a*=.5;}return s/.96875;}
float fbm3(vec2 p){float a=.5,s=0.;for(int i=0;i<3;i++){s+=a*vn(p);p=ROT*p*2.02+17.3;a*=.5;}return s/.875;}
float vn1(float x){return vn(vec2(x,.37));}
mat2 rot(float a){float c=cos(a),s=sin(a);return mat2(c,s,-s,c);}
float sdBox(vec2 p,vec2 b){vec2 d=abs(p)-b;return length(max(d,0.))+min(max(d.x,d.y),0.);}
float sdSeg(vec2 p,vec2 a,vec2 b){vec2 pa=p-a,ba=b-a;return length(pa-ba*sat(dot(pa,ba)/dot(ba,ba)));}
float lum(vec3 c){return dot(c,vec3(.2126,.7152,.0722));}
/* sRGB hex colours are authored in display space; light is computed in linear */
vec3 lin(vec3 c){return pow(c,vec3(2.2));}
/* words: x = coverage now visible, y = raw coverage, z = flag */
vec3 words(vec2 px){vec4 t=texture(uText,px/vec2(1080.,1920.));return vec3(t.a*t.g,t.a,t.b);}
vec3 wordsLod(vec2 px,float lod){vec4 t=textureLod(uText,px/vec2(1080.,1920.),lod);return vec3(t.a*t.g,t.a,t.b);}
float soft(vec2 px){return texture(uSoft,px/vec2(1080.,1920.)).r;}
float wide(vec2 px){return texture(uWide,px/vec2(1080.,1920.)).r;}
vec3 preAt(vec2 px){return texture(uPre,vec2(px.x/1080.,1.-px.y/1920.)).rgb;}
bool inPage(vec2 px){return px.x>0.&&px.y>0.&&px.x<1080.&&px.y<1920.;}
vec3 blackbody(float k){ /* 1000..12000 K, linear, normalised to max 1 */
  float t=k/100.;vec3 c;
  c.r=t<=66.?1.:sat(1.2929*pow(t-60.,-.1332));
  c.g=t<=66.?sat(.39008*log(t)-.63184):sat(1.1299*pow(t-60.,-.0755));
  c.b=t>=66.?1.:(t<=19.?0.:sat(.54321*log(t-10.)-1.19625));
  return pow(c,vec3(2.2));}
`;

export const SCENE_MAIN = /* glsl */ `
void main(){
  vec2 px=vec2(gl_FragCoord.x,uRes.y-gl_FragCoord.y)*(1080./uRes.x);
  float mask=0.;
  vec3 c=scene(px,mask);
  /* light words burn a little brighter, dark ones take more ink */
  c*=mix(1.,exp2(uPress),sat(mask));
  fragColor=vec4(uMask>.5?vec3(mask):max(c,0.),1.);
}`;

export const VERT = /* glsl */ `#version 300 es
in vec2 a;void main(){gl_Position=vec4(a,0.,1.);}`;

export const COPY = /* glsl */ `#version 300 es
precision highp float;uniform sampler2D uTex;uniform vec2 uRes;uniform float uLod;uniform float uText01;out vec4 o;
void main(){vec2 uv=gl_FragCoord.xy/uRes;vec4 t=textureLod(uTex,uv,uLod);o=uText01>.5?vec4(vec3(t.a*t.g),1.):t;}`;

/** Text textures are stored top row first, FBOs bottom row first: this keeps every blur in text orientation. */
export const BLUR = /* glsl */ `#version 300 es
precision highp float;uniform sampler2D uTex;uniform vec2 uRes;uniform vec2 uDir;out vec4 o;
void main(){vec2 uv=gl_FragCoord.xy/uRes,d=uDir/uRes;
vec4 s=texture(uTex,uv)*.1964825502;
s+=(texture(uTex,uv+d*1.4117647)+texture(uTex,uv-d*1.4117647))*.2969069647;
s+=(texture(uTex,uv+d*3.2941176)+texture(uTex,uv-d*3.2941176))*.0944703979;
s+=(texture(uTex,uv+d*5.1764706)+texture(uTex,uv-d*5.1764706))*.0103813624;o=s;}`;

export const BRIGHT = /* glsl */ `#version 300 es
precision highp float;uniform sampler2D uTex;uniform vec2 uRes;uniform vec2 uSrc;uniform float uThr;out vec4 o;
void main(){vec2 uv=gl_FragCoord.xy/uRes;vec2 e=1./uSrc;vec3 c=vec3(0.);
for(int y=0;y<2;y++)for(int x=0;x<2;x++){vec3 s=texture(uTex,uv+(vec2(x,y)*2.-1.)*e).rgb;c+=min(s,vec3(24.));}
c*=.25;float l=max(c.r,max(c.g,c.b));float k=max(l-uThr,0.);k=k*k/(k+.6);o=vec4(c*(k/max(l,1e-4)),1.);}`;

export const MIX = /* glsl */ `#version 300 es
precision highp float;uniform sampler2D uA;uniform sampler2D uB;uniform float uK;uniform vec2 uRes;out vec4 o;
void main(){vec2 uv=gl_FragCoord.xy/uRes;o=mix(texture(uA,uv),texture(uB,uv),uK);}`;

export const SPRITE_V = /* glsl */ `#version 300 es
in vec2 a;in vec4 s;in vec4 c;out vec2 q;out vec4 col;out float softn;
void main(){q=a;col=vec4(c.rgb,1.);softn=s.w;vec2 px=s.xy+a*s.z;vec2 ndc=px/vec2(1080.,1920.)*2.-1.;gl_Position=vec4(ndc.x,-ndc.y,0.,1.);}`;
export const SPRITE_F = /* glsl */ `#version 300 es
precision highp float;in vec2 q;in vec4 col;in float softn;out vec4 o;
void main(){float d=length(q);if(d>1.)discard;float f=softn>=0.?mix(smoothstep(1.,.82,d)*(.8+.2*smoothstep(.5,.95,d)),exp(-d*d*4.5)*(1.-d*d),softn):exp(-d*d*9.)+exp(-d*d*60.)*2.;o=vec4(col.rgb*f,1.);}`;

/** The film stock: everything that happens after light leaves the set. */
/** Pictures of the library laid over the print: light, dust, snow, stains, objects. Compiled only when a film uses them. */
const VEILS = (n: number): string => (n === 0 ? '' : /* glsl */ `
${Array.from({ length: n }, (_, i) => `uniform sampler2D uV${i};uniform vec4 uVa${i};uniform vec4 uVb${i};`).join('')}
uniform vec2 uClock; // seconds, length of the film
vec3 lay(vec3 c,vec4 v,float amount,float blend){
  if(blend<.5)return 1.-(1.-clamp(c,0.,1.))*(1.-v.rgb*v.a*amount);
  if(blend<1.5)return c*mix(vec3(1.),v.rgb,v.a*amount);
  if(blend<2.5){vec3 k=clamp(c,0.,1.);vec3 s=mix(k-(1.-2.*v.rgb)*k*(1.-k),k+(2.*v.rgb-1.)*(sqrt(k)-k),step(.5,v.rgb));return mix(c,s,v.a*amount);}
  return mix(c,v.rgb,v.a*amount);}
/* a: amount, blend, motion, width/height of the picture | b: x, y, width (0 = covers the frame), turn */
vec3 veil(vec3 c,sampler2D tx,vec4 a,vec4 b,vec2 uv){
  vec2 p=vec2(uv.x,1.-uv.y);float k=uClock.x/uClock.y;
  if(b.z>0.){float s=sin(b.w),d=cos(b.w);vec2 q=mat2(d,-s,s,d)*((p-b.xy)*vec2(.5625,1.))/(b.z*.5625);q=vec2(q.x,q.y*a.w)+.5;
    if(min(q.x,q.y)<0.||max(q.x,q.y)>1.)return c;return lay(c,texture(tx,q),a.x,a.y);}
  if(a.z>2.5){ /* a whole number of turns, so that a loop closes */
    float way=a.z>3.5?-1.:1.;vec2 q=vec2(p.x*.5625/a.w,p.y);
    float n1=max(1.,floor(uClock.y*.045+.5)),n2=max(1.,floor(uClock.y*.085+.5));
    vec4 v=texture(tx,q+vec2(.022*sin(6.2832*k*2.+p.y*4.),way*n1*k));c=lay(c,v,a.x*.7,a.y);
    v=texture(tx,q*.6+vec2(.37+.03*sin(6.2832*k*3.+p.y*3.),.21+way*n2*k));return lay(c,v,a.x,a.y);}
  float r=a.w/.5625;vec2 q=(p-.5)*(r>1.?vec2(1./r,1.):vec2(1.,r));
  if(a.z>1.5){q=q*.9+.045*vec2(sin(6.2832*k),cos(6.2832*k));a.x*=.8+.2*sin(6.2832*k*2.+1.);}
  else if(a.z>.5){float f=floor(uFrame/2.);q*=.94;if(h(f+2.)>.5)q.x=-q.x;if(h(f+7.)>.5)q.y=-q.y;q+=(vec2(h(f+11.),h(f+17.))-.5)*.05;a.x*=.7+.3*h(f+23.);}
  return lay(c,texture(tx,q+.5),a.x,a.y);}
`);
export const FILM = (veils: number): string => /* glsl */ `#version 300 es
precision highp float;
uniform sampler2D uTex;uniform sampler2D uB1;uniform sampler2D uB2;uniform sampler2D uB3;uniform sampler2D uOver;uniform sampler2D uNoise;uniform sampler2D uGrainTex;
uniform vec2 uRes;uniform float uFrame;uniform vec2 uWeave;uniform float uRawMode;
uniform float uExposure;uniform float uBloom;uniform float uHal;uniform float uVig;uniform float uGrain;uniform float uCA;uniform float uSat;uniform float uOverA;
uniform vec3 uLift;uniform vec3 uGain;uniform float uScratch;uniform float uFade;
out vec4 o;
float h(float n){return fract(sin(n*127.1)*43758.5453);}
vec3 filmic(vec3 x){vec3 a=(x*(2.51*x+.03))/(x*(2.43*x+.59)+.14);return clamp(a,0.,1.);}
${VEILS(veils)}
void main(){
  vec2 uv=gl_FragCoord.xy/uRes;
  /* QA mode: red = words on the set, green = subtitles and signature */
  if(uRawMode>.5){o=vec4(clamp(texture(uTex,uv).r,0.,1.),texture(uOver,vec2(uv.x,1.-uv.y)).a*uOverA,0.,1.);return;}
  vec2 st=uv+uWeave/vec2(1080.,1920.);
  vec2 q=st-.5;float r2=dot(q*vec2(.5625,1.)*1.6,q*vec2(.5625,1.)*1.6);
  vec2 ca=q*r2*uCA/1080.;
  vec3 c;c.r=texture(uTex,st+ca).r;c.g=texture(uTex,st).g;c.b=texture(uTex,st-ca).b;
  vec3 b1=texture(uB1,st).rgb,b2=texture(uB2,st).rgb,b3=texture(uB3,st).rgb;
  c+=(b1*.5+b2*.32+b3*.18)*uBloom;
  /* halation: light scatters back through the red-sensitive layer */
  float hl=dot(b2*.6+b3*.4,vec3(.4,.4,.2));c+=vec3(1.,.28,.06)*hl*uHal;
  c*=mix(1.,1.-smoothstep(.12,1.15,r2)*.92,uVig);
  c*=uExposure;
  float l=dot(c,vec3(.2126,.7152,.0722));
  c=mix(vec3(l),c,uSat*(1.-.35*smoothstep(1.2,5.,l)));
  c=max(c*uGain+uLift*(1.-smoothstep(0.,.5,l)),0.);
  c=filmic(c*.82);
  c=pow(c,vec3(1./2.2));
  ${Array.from({ length: veils }, (_, i) => `c=veil(c,uV${i},uVa${i},uVb${i},st);`).join('')}
  /* titles are burnt into the print, so they share its grain */
  vec4 t=texture(uOver,vec2(st.x,1.-st.y));c=mix(c,t.a>0.?t.rgb/max(t.a,1e-4):vec3(0.),t.a*uOverA);
  /* old print damage */
  if(uScratch>0.){
    float f=floor(uFrame/2.);
    for(int i=0;i<3;i++){float fi=float(i);float x=h(floor(uFrame/(7.+fi*5.))+fi*17.);float on=step(.55,h(floor(uFrame/(11.+fi*3.))+fi*31.));float w=.0009+.0008*h(fi+f);float s=smoothstep(w,0.,abs(uv.x-x-.002*sin(uv.y*9.+f)));c+=s*on*uScratch*.35*(.5+.5*h(floor(uv.y*60.)+f));}
    vec2 sp=vec2(h(f+3.),h(f+9.));float d=length((uv-sp)*vec2(.5625,1.)+.004*(texture(uNoise,uv*3.).rg-.5));c-=smoothstep(.006*h(f+1.),0.,d)*uScratch*step(.5,h(f+21.));
    vec2 sp2=vec2(h(f+13.),h(f+19.));float d2=length((uv-sp2)*vec2(.5625,1.));c+=smoothstep(.0035*h(f+5.),0.,d2)*uScratch*step(.4,h(f+27.));
  }
  /* grain: soft-edged, stronger in the mid-tones, monochrome with a breath of colour */
  vec2 g=floor(gl_FragCoord.xy)+.5;
  vec2 go=floor(vec2(h(uFrame*1.31+.7),h(uFrame*2.17+.3))*512.);
  vec4 gr=texture(uGrainTex,(g+go)/512.)-.5;
  float ll=dot(c,vec3(.299,.587,.114));
  float amp=uGrain*(.30+1.5*ll*(1.-ll));
  c+=(gr.rrr*.86+(gr.gba-gr.rrr)*.14)*amp*1.5;
  c*=uFade;
  o=vec4(c+(h(dot(gl_FragCoord.xy,vec2(.0131,.0717))+uFrame*.01)-.5)/255.,1.);
}`;
