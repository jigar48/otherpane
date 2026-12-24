import type { LookId } from "../looks.ts";

const HEAD = `#version 300 es
precision highp float;
in vec2 uv; out vec4 color;
uniform sampler2D now; uniform vec2 dot1;
vec3 at(vec2 p){ return texture(now, p).rgb; }
float lum(vec3 c){ return dot(c, vec3(.299,.587,.114)); }
`;
export const FULL = `#version 300 es
in vec2 corner; out vec2 uv;
void main(){ uv = corner * .5 + .5; gl_Position = vec4(corner, 0., 1.); }`;

/** Camera picture into our own picture: upright, and mirrored for the front camera. */
export const TAKE = HEAD + `uniform float flip;
void main(){ vec2 p = vec2(flip > .5 ? 1. - uv.x : uv.x, uv.y); color = vec4(at(p), 1.); }`;
export const COPY = HEAD + `uniform vec3 gain; void main(){ color = vec4(at(uv) * gain, 1.); }`;
export const BLEND = HEAD + `uniform float part; void main(){ color = vec4(at(uv), part); }`;

const EDGE = `
vec2 sobel(vec2 p, vec2 d){
  float a=lum(at(p+d*vec2(-1,-1))), b=lum(at(p+d*vec2(0,-1))), c=lum(at(p+d*vec2(1,-1))),
        e=lum(at(p+d*vec2(-1,0))), g=lum(at(p+d*vec2(1,0))),
        h=lum(at(p+d*vec2(-1,1))), i=lum(at(p+d*vec2(0,1))), j=lum(at(p+d*vec2(1,1)));
  return vec2(c+2.*g+j-a-2.*e-h, h+2.*i+j-a-2.*b-c);
}
float noise(vec2 p){ return fract(sin(dot(p, vec2(12.9898,78.233))) * 43758.5453); }
float soft(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.-2.*f);
  return mix(mix(noise(i),noise(i+vec2(1,0)),f.x), mix(noise(i+vec2(0,1)),noise(i+vec2(1,1)),f.x), f.y); }
`;

export const LOOK: Record<LookId, string> = {
  // Of four small squares around each dot, take the calmest one. That paints flat areas and keeps the borders sharp.
  cartoon: HEAD + EDGE + `void main(){
    vec3 best=vec3(0); float least=1e9;
    for(int q=0;q<4;q++){
      vec2 s=vec2(q%2==0?-1.:1., q<2?-1.:1.); vec3 m=vec3(0), v=vec3(0);
      for(int y=0;y<4;y++) for(int x=0;x<4;x++){ vec3 c=at(uv+s*vec2(x,y)*dot1*1.7); m+=c; v+=c*c; }
      m/=16.; v=abs(v/16.-m*m); float k=v.r+v.g+v.b; if(k<least){ least=k; best=m; }
    }
    float l=lum(best), step5=5., t=l*step5, f=floor(t)+smoothstep(.35,.65,fract(t));
    vec3 c=best*((f/step5+.06)/max(l,.03)); c=mix(vec3(lum(c)),c,1.18);
    float e=length(sobel(uv,dot1*1.3));
    color=vec4(clamp(c,0.,1.)*(1.-.88*smoothstep(.32,.62,e)),1.);
  }`,
  pencil: HEAD + EDGE + `void main(){
    vec2 px=uv/dot1; float l=lum(at(uv)), wide=0.;
    for(int i=0;i<12;i++){ float a=float(i)*2.4; wide+=lum(at(uv+vec2(cos(a),sin(a))*dot1*(3.+float(i)*.9))); }
    wide/=12.;
    float line=smoothstep(.72,1.02,(l+.05)/(wide+.05)); line*=1.-.75*smoothstep(.12,.6,length(sobel(uv,dot1)));
    float grain=soft(px*.9)*.6+soft(px*2.1)*.4, h1=soft(vec2(px.x+px.y,(px.x-px.y)*.16)*.42), h2=soft(vec2(px.x-px.y,(px.x+px.y)*.16)*.42);
    float shade=1.; shade-=.42*smoothstep(.62,.18,l)*smoothstep(.3,.75,h1); shade-=.38*smoothstep(.36,.06,l)*smoothstep(.3,.75,h2);
    float g=clamp(line*shade-.07*grain,0.,1.);
    color=vec4(mix(vec3(.17,.16,.19),vec3(.975,.96,.925),g),1.);
  }`,
  heat: HEAD + `vec3 ramp(float t){
      vec3 a=vec3(.05,.02,.2),b=vec3(.32,.06,.55),c=vec3(.86,.2,.36),d=vec3(.99,.6,.14),e=vec3(1.,.97,.72); t=clamp(t,0.,1.)*4.;
      return t<1.?mix(a,b,t):t<2.?mix(b,c,t-1.):t<3.?mix(c,d,t-2.):mix(d,e,t-3.); }
    void main(){ vec3 s=at(uv)*2.; for(int i=0;i<8;i++){ float a=float(i)*.785; s+=at(uv+vec2(cos(a),sin(a))*dot1*3.); }
      s/=10.; color=vec4(ramp(smoothstep(.03,.92,lum(s)*.72+s.r*.34)),1.); }`,
  neon: HEAD + EDGE + `void main(){
    vec3 glow=vec3(0); vec3 base=at(uv);
    for(int i=0;i<10;i++){ float a=float(i)*2.4, r=float(i)*.75; vec2 p=uv+vec2(cos(a),sin(a))*dot1*r; vec2 g=sobel(p,dot1*1.4);
      float k=smoothstep(.16,.75,length(g)), h=atan(g.y,g.x)*.159+.5+uv.x*.35;
      vec3 c=.5+.5*cos(6.283*(h+vec3(.0,.36,.62))); glow+=(c*c+.08)*k*(i==0?1.5:.5/(1.+r*.35)); }
    color=vec4(clamp(base*vec3(.05,.05,.11)+glow,0.,1.),1.);
  }`,
  vanish: COPY,
  before: COPY,
  freeze: COPY,
};

/** Puts the window on the picture. The edge distance to four straight sides gives a clean border at any angle. */
export const WINDOW = HEAD + `uniform sampler2D inside; uniform vec2 q[4]; uniform vec2 size; uniform float shown; uniform float line;
void main(){
  vec2 p=vec2(uv.x,1.-uv.y)*size; float d=-1e9;
  for(int i=0;i<4;i++){ vec2 a=q[i]*size.y, b=q[(i+1)%4]*size.y, e=b-a; float l=max(length(e),1e-3); d=max(d, dot(p-a, vec2(e.y,-e.x)/l)); }
  vec3 o=at(uv), i=texture(inside,uv).rgb;
  float in_=smoothstep(.75,-.75,d)*shown, rim=(smoothstep(line+.75,line-.75,abs(d-line*.5)))*shown, shadow=.38*exp(-max(d,0.)/(line*3.5))*step(0.,d)*shown;
  vec3 c=mix(o*(1.-shadow),i,in_); color=vec4(mix(c,vec3(1.),rim),1.);
}`;

/** Turns the slanted window into a straight picture. */
export const STRAIGHT = HEAD + `uniform mat3 way;
void main(){ vec3 p=way*vec3(uv.x,1.-uv.y,1.); vec2 s=p.xy/p.z; color=vec4(at(vec2(s.x,1.-s.y)),1.); }`;

/** A sheet of paper that can be crumpled into a ball. */
export const PAPER_V = `#version 300 es
in vec2 corner; out vec2 uv; out float fold; out vec2 paper;
uniform vec2 mid; uniform vec2 half_; uniform float turn; uniform float ball; uniform vec2 size; uniform float grow;
float n(vec2 p){ return fract(sin(dot(p, vec2(41.3,289.1)))*43758.5453)*2.-1.; }
void main(){
  uv=corner*.5+.5; vec2 cell=floor(corner*6.+.5); float r=n(cell), s=n(cell+7.);
  vec2 p=corner; float b=clamp(ball,0.,1.);
  float len=max(length(p),1e-3); vec2 round_=p/len*min(len,1.)*.34+vec2(r,s)*.09; p=mix(p*half_, round_*half_.y*1.15+vec2(0.), b*b*(3.-2.*b)); p+=vec2(r,s)*half_.y*.10*sin(b*3.1416);
  fold=mix(0.,r*.5+s*.35,min(1.,b*1.6)); paper=corner*half_/half_.y;
  p*=grow; float c=cos(turn), z=sin(turn); p=vec2(c*p.x-z*p.y, z*p.x+c*p.y)+mid;
  gl_Position=vec4(p.x/size.x*2.-1., 1.-p.y*2., 0., 1.);
}`;
export const PAPER_F = `#version 300 es
precision highp float; in vec2 uv; in float fold; in vec2 paper; out vec4 color;
uniform sampler2D now; uniform float shape; uniform float ink; uniform float shadow; uniform float lit; uniform vec4 image;
void main(){
  if(shadow>0.){ vec2 e=abs(paper)-vec2(shape,1.)+.16; float d=length(max(e,0.))/.16; color=vec4(0.,0.,0.,shadow*smoothstep(1.,0.,d)); return; }
  vec2 p=(uv-image.xy)/image.zw; vec3 sheet=vec3(.985,.98,.965);
  float in_=step(0.,p.x)*step(p.x,1.)*step(0.,p.y)*step(p.y,1.);
  vec3 c=mix(sheet, mix(vec3(.80,.78,.74), texture(now,vec2(p.x,1.-p.y)).rgb, ink), in_);
  c*=1.+fold*.55; c=mix(c,vec3(1.,.36,.23),lit*(1.-in_)*.9); color=vec4(c,1.);
}`;

/** Little rings that show where the app sees your fingertips. */
export const DOT_F = `#version 300 es
precision highp float; in vec2 uv; out vec4 color; uniform vec4 tint;
void main(){ float d=length(uv-.5)*2.; float ring=smoothstep(1.,.86,d)*smoothstep(.5,.62,d); color=vec4(tint.rgb,tint.a*ring); }`;
