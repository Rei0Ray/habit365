// ドット絵アイテム（すべてオリジナル）。町の1マス = 24x12px の斜め見下ろし。
// 絵は「プログラムで描く」方式なので、画像ファイルは不要。追加するときは SP と THEMES に足す。
//   n: 名前 / w,d: 占有マス / p: 値段 / g: 夜の明かり [x, y, 半径] / f: 描き方
export const TW=12;
export const TH=6;
export const hex=c=>c.length===4?[1,2,3].map(i=>parseInt(c[i]+c[i],16)):[parseInt(c.slice(1,3),16),parseInt(c.slice(3,5),16),parseInt(c.slice(5,7),16)];
const toHex=a=>'#'+a.map(v=>Math.max(0,Math.min(255,Math.round(v))).toString(16).padStart(2,'0')).join('');
export const mul=(c,k)=>toHex(hex(c).map(v=>v*k));
export const mixc=(a,b,t)=>{const x=hex(a),y=hex(b);return toHex(x.map((v,i)=>v+(y[i]-v)*t))};
export class Px{
  constructor(w,h,ox,oy){this.w=w;this.h=h;this.ox=ox;this.oy=oy;this.b=new Array(w*h).fill(null)}
  set(x,y,c){x=Math.round(x+this.ox);y=Math.round(y+this.oy);if(x>=0&&y>=0&&x<this.w&&y<this.h)this.b[y*this.w+x]=c}
  pt(x,y,z=0){return [(x-y)*TW,(x+y)*TH-z]}
  rect(x,y,w,h,c){for(let j=0;j<h;j++)for(let i=0;i<w;i++)this.set(x+i,y+j,c)}
  line(x0,y0,x1,y1,c,t=1){const n=Math.max(Math.abs(x1-x0),Math.abs(y1-y0),1);for(let i=0;i<=n;i++)this.rect(Math.round(x0+(x1-x0)*i/n),Math.round(y0+(y1-y0)*i/n),t,1,c)}
  l3(a,b,c,t=1){const p=this.pt(...a),q=this.pt(...b);this.line(p[0],p[1],q[0],q[1],c,t)}
  poly(ps,c){const ys=ps.map(p=>p[1]),xs=ps.map(p=>p[0]);
    for(let y=Math.floor(Math.min(...ys));y<=Math.ceil(Math.max(...ys));y++)for(let x=Math.floor(Math.min(...xs));x<=Math.ceil(Math.max(...xs));x++){
      let ins=false;const X=x+.5,Y=y+.5;for(let i=0,j=ps.length-1;i<ps.length;j=i++){const[a,b]=ps[i],[e,f]=ps[j];if((b>Y)!==(f>Y)&&X<(e-a)*(Y-b)/(f-b)+a)ins=!ins}
      if(ins)this.set(x,y,typeof c==='function'?c(x,y):c)}}
  p3(ps,c){this.poly(ps.map(p=>this.pt(...p)),c)}
  box(x,y,z,w,d,h,t,l,r){const X=x+w,Y=y+d;
    this.p3([[x,Y,z],[X,Y,z],[X,Y,z+h],[x,Y,z+h]],l);this.p3([[X,Y,z],[X,y,z],[X,y,z+h],[X,Y,z+h]],r);this.p3([[x,y,z+h],[X,y,z+h],[X,Y,z+h],[x,Y,z+h]],t)}
  hip(x,y,z,w,d,h,l,r){const X=x+w,Y=y+d,a=[x+w/2,y+d/2,z+h];this.p3([[x,y,z],[X,y,z],[X,Y,z],[x,Y,z]],r);this.p3([[x,Y,z],[X,Y,z],a],l);this.p3([[X,Y,z],[X,y,z],a],r)}
  gable(x,y,z,w,d,h,roof,wall,ov=.12){const X=x+w,Y=y+d,m=y+d/2;
    this.p3([[x-ov,y-ov,z-1],[X+ov,y-ov,z-1],[X+ov,m,z+h],[x-ov,m,z+h]],mul(roof,.72));
    this.p3([[X,Y,z],[X,y,z],[X,m,z+h]],wall);
    this.p3([[x-ov,Y+ov,z-2],[X+ov,Y+ov,z-2],[X+ov,m,z+h],[x-ov,m,z+h]],roof);
    for(const t of[.28,.56,.84]){const yy=Y+ov-(d/2+ov)*t,zz=z-2+(h+2)*t;this.l3([x-ov,yy,zz],[X+ov,yy,zz],mul(roof,.84))}
    this.l3([X+ov,Y+ov,z-2],[X+ov,m,z+h],mul(roof,1.18));this.l3([X+ov,y-ov,z-1],[X+ov,m,z+h],mul(roof,.6));this.l3([x-ov,m,z+h],[X+ov,m,z+h],mul(roof,1.18))}
  ell(cx,cy,rx,ry,c){for(let y=-Math.ceil(ry);y<=ry;y++)for(let x=-Math.ceil(rx);x<=rx;x++)if((x/(rx+.3))**2+(y/(ry+.3))**2<=1)this.set(cx+x,cy+y,c)}
  cyl(cx,cy,r,h,top,side){for(let x=-r;x<=r;x++){const e=Math.round(Math.sqrt(Math.max(0,1-(x/(r+.3))**2))*r/2);const c=x<-r*.3?mul(side,1.12):x>r*.4?mul(side,.75):side;for(let y=-h;y<=e;y++)this.set(cx+x,cy+y,c)}this.ell(cx,cy-h,r,r/2,top)}
  blob(cx,cy,rx,ry,pal,seed=1){for(let y=-Math.ceil(ry);y<=ry;y++)for(let x=-Math.ceil(rx);x<=rx;x++){const u=x/(rx+.3),v=y/(ry+.3),d=u*u+v*v;const n=((x*73+y*151+seed*37)&15)/15;if(d<=1&&!(d>.86&&n>.8)){const s=u*.5+v*.85+(n-.5)*.38;this.set(cx+x,cy+y,s<-.5?pal[0]:s<.05?pal[1]:s<.52?pal[2]:pal[3])}}}
  map(x,y,rows,pal){rows.forEach((r,j)=>[...r].forEach((ch,i)=>{if(pal[ch])this.set(x+i,y+j,pal[ch])}))}
  outline(){const o=this.b.slice();for(let y=0;y<this.h;y++)for(let x=0;x<this.w;x++){if(this.b[y*this.w+x])continue;let c=null;for(const[i,j]of[[0,1],[1,0],[-1,0],[0,-1]]){const X=x+i,Y=y+j;if(X>=0&&Y>=0&&X<this.w&&Y<this.h&&this.b[Y*this.w+X]){c=this.b[Y*this.w+X];break}}if(c)o[y*this.w+x]=mixc(mul(c,.42),'#3a2438',.35)}this.b=o;return this}
}
const G=['#a9d36c','#7cb85a','#4f9450','#33704a'],PINE=['#8cc07a','#569a63','#35764f','#235843'],SAK=['#ffe9ef','#ffc7d8','#f49dba','#d67399'],MOM=['#ffc06a','#f5813f','#dc4f35','#a93436'],SNOW=['#ffffff','#eef6fc','#cfe2f0','#a8c4dc'],STONE=['#dcdcd2','#b9bab2','#92968f','#6f7672'];
const WD='#a4693f',WL='#c98d56',WT='#e2b077';
const trunk=(p,x,y,h,w=3)=>{p.rect(x,y-h,w,h,'#8a5a3c');p.rect(x,y-h,1,h,'#b17c50');p.rect(x-1,y-1,w+2,2,'#74492f')};
export const SP={
 // ---- 和の庭
 torii:{n:'朱の鳥居',w:2,d:1,p:600,f(p){const R='#e2553c',D='#a93430';
   for(const x of[.3,1.7]){const[a,b]=p.pt(x,.5);p.rect(a-2,b-2,5,3,'#4b4650');p.rect(a-1,b-29,3,27,R);p.rect(a+1,b-29,1,27,D);p.rect(a-1,b-29,1,27,'#f58a63')}
   p.box(.15,.42,20,1.7,.16,3,'#f58a63',R,D);p.box(-.05,.36,29,2.1,.28,4,'#f58a63',R,D);p.box(-.12,.32,33,2.24,.36,2,'#6a6370','#4b4650','#35313c');const[a,b]=p.pt(1,.58,29);p.rect(a-1,b,3,5,'#f2d9a0')}},
 tea:{n:'小さな茶室',w:2,d:2,p:800,f(p){p.box(.1,.1,0,1.8,1.8,3,'#b98a5c',WD,'#7d4e33');p.box(.25,.25,3,1.5,1.5,17,'#f3e6c8','#f6ead0','#d9c49c');
   for(const t of[.25,1,1.75]){p.l3([t,1.75,3],[t,1.75,20],'#7d5238');p.l3([1.75,t,3],[1.75,t,20],'#64402e')}
   p.p3([[.36,1.75,4],[.92,1.75,4],[.92,1.75,16],[.36,1.75,16]],'#fffaf0');p.l3([.64,1.75,4],[.64,1.75,16],'#b98a5c');p.l3([.36,1.75,10],[.92,1.75,10],'#b98a5c');
   const[a,b]=p.pt(1.75,1.35,11);p.ell(a,b,3,4,'#7d5238');p.ell(a,b,2,3,'#ffe39a');p.rect(a,b-3,1,7,'#7d5238');
   p.hip(-.08,-.08,20,2.16,2.16,17,'#7c8a78','#566459');for(const t of[.3,.6]){const o=-.08+1.08*t,q=2.08-1.08*t,z=20+17*t;p.l3([o,q,z],[q,q,z],'#67766a');p.l3([q,o,z],[q,q,z],'#46534b')}const[c,e]=p.pt(1,1,37);p.rect(c-2,e-1,5,3,'#a9b49c')}},
 pond:{n:'鯉のいる池',w:2,d:2,p:300,f(p){const c=12;p.ell(0,c,20,10,'#8b8f88');for(let i=0;i<16;i++){const a=i/16*6.283;p.blob(Math.cos(a)*19,c+Math.sin(a)*9,3.6,2.6,STONE,i)}p.ell(0,c,15,6,'#4ba3b8');p.ell(1,c+1,13,5,'#66bfca');p.line(-8,c-3,-3,c-3,'#b6e8e6');p.line(4,c+3,9,c+3,'#b6e8e6');
   p.map(-7,c-1,['.ww..o','owwoow','.oo..o'],{w:'#fff6ec',o:'#ef6b3a'});p.map(3,c-3,['o..oo.','.owwoo','o..o..'],{w:'#fff6ec',o:'#ef6b3a'});p.ell(-2,c+4,2,1,'#5da55a');p.set(-2,c+3,'#ffb4cc')}},
 bridge:{n:'朱の太鼓橋',w:2,d:1,p:300,f(p){const z=t=>Math.sin(t*Math.PI)*11+1;for(const yy of[.18]){for(let i=0;i<=24;i++){const t=i/24,[a,b]=p.pt(t*2,yy,z(t));p.rect(a,b-6,1,i%6?1:6,'#c4452f')}}
   for(let i=0;i<20;i++){const t=i/20,u=(i+1)/20;p.p3([[t*2,.15,z(t)],[u*2,.15,z(u)],[u*2,.85,z(u)],[t*2,.85,z(t)]],i%2?'#e0a76c':'#cf9358');p.p3([[t*2,.85,z(t)],[u*2,.85,z(u)],[u*2,.85,z(u)-3],[t*2,.85,z(t)-3]],'#a93430')}
   for(let i=0;i<=24;i++){const t=i/24,[a,b]=p.pt(t*2,.85,z(t));p.rect(a,b-7,1,2,'#ee6a48');if(i%6==0){p.rect(a,b-8,2,8,'#d94c36');p.set(a,b-9,'#f2c14e')}}}},
 matsu:{n:'松の木',w:1,d:1,p:200,f(p){p.line(-1,6,-3,-2,'#8a5a3c',3);p.line(-3,-2,2,-10,'#8a5a3c',3);p.line(2,-10,0,-18,'#74492f',2);p.blob(-6,-5,7,3.4,PINE,1);p.blob(6,-11,7,3.4,PINE,4);p.blob(-1,-20,8,4.6,PINE,7)}},
 sakura:{n:'さくらの木',w:1,d:1,p:250,f(p){trunk(p,-1,7,14);p.line(0,-5,-6,-10,'#8a5a3c',2);p.blob(-6,-14,8,7,SAK,2);p.blob(7,-13,7,6,SAK,5);p.blob(0,-20,9,8,SAK,9);p.set(-9,6,'#f49dba');p.set(8,8,'#ffc7d8');p.set(5,5,'#f49dba')}},
 momiji:{n:'もみじ',w:1,d:1,p:250,f(p){trunk(p,-1,7,13);p.blob(-6,-11,7,6,MOM,3);p.blob(6,-12,7,6,MOM,6);p.blob(0,-18,8,7,MOM,1);p.set(-8,7,'#f5813f');p.set(7,6,'#dc4f35')}},
 toro:{n:'石どうろう',w:1,d:1,p:100,f(p){p.cyl(0,6,6,2,STONE[0],STONE[2]);p.cyl(0,4,2,8,STONE[0],STONE[1]);p.cyl(0,-4,5,2,STONE[0],STONE[2]);p.rect(-3,-13,7,8,'#92968f');p.rect(-2,-12,2,5,'#ffe27a');p.rect(1,-12,2,5,'#f5b84a');p.poly([[-8,-12],[9,-12],[3,-19],[-2,-19]],(x)=>x<0?'#b9bab2':'#7f8682');p.rect(-1,-22,3,3,'#dcdcd2')},g:[0,-10,16]},
 wagasa:{n:'野だて傘と縁台',w:1,d:1,p:200,f(p){p.box(.12,.3,4,.76,.5,3,'#f0644c','#d1402f','#a62f2c');for(const[x,y]of[[.16,.76],[.84,.76],[.84,.34]]){const[a,b]=p.pt(x,y);p.rect(a,b-4,1,4,'#7d5238')}p.rect(0,-20,1,20,'#8a5a3c');p.poly([[-13,-14],[14,-14],[6,-22],[1,-24],[-5,-22]],(x,y)=>Math.abs((x+.5)/(y+26))<.32?'#fff1dc':x<0?'#ea5b45':'#c23c30');p.line(-12,-14,12,-14,'#a62f2c');p.rect(3,3,3,1,'#fff');p.rect(3,2,1,1,'#ffb4cc');p.rect(5,2,1,1,'#a9d36c')}},
 bamboo:{n:'竹むら',w:1,d:1,p:100,f(p){for(const[x,y,h]of[[-6,4,22],[5,4,24],[-1,8,28]]){p.rect(x,y-h,2,h,'#7fb552');p.rect(x,y-h,1,h,'#b4d978');for(let k=5;k<h;k+=6)p.rect(x,y-k,2,1,'#4f8a45')}for(const[x,y]of[[-9,-15],[-4,-20],[2,-19],[6,-16],[-2,-12],[4,-10]]){p.map(x,y,['gg...','.ggG.','...GG'],{g:'#8fc95e',G:'#4f9450'})}}},
 steps:{n:'飛び石',w:1,d:1,p:50,f(p){p.blob(-5,4,4,2,STONE,1);p.blob(3,6,5,2.4,STONE,5);p.blob(-2,9,3,1.6,STONE,8)}},
 // ---- 夜のキャンプ
 tent:{n:'三角テント',w:2,d:2,p:600,f(p){const O='#f2a03d';p.p3([[.1,.1,0],[1.9,.1,0],[1.9,1,30],[.1,1,30]],'#b5642c');p.p3([[1.9,1.9,0],[1.9,.1,0],[1.9,1,30]],'#d97b2f');p.p3([[1.9,1.4,0],[1.9,.6,0],[1.9,1,22]],'#5b3a4a');p.p3([[1.9,1.25,0],[1.9,.95,0],[1.9,1,14]],'#ffd977');p.p3([[.1,1.9,0],[1.9,1.9,0],[1.9,1,30],[.1,1,30]],O);p.p3([[.55,1.9,0],[.85,1.9,0],[.85,1,30],[.55,1,30]],'#fff0d0');p.l3([.1,1.9,0],[1.9,1.9,0],'#c97328');p.l3([1.9,1.9,0],[1.9,1,30],'#ffc36b');const[a,b]=p.pt(1.9,1,30);p.rect(a,b-6,1,6,'#7d5238');p.map(a+1,b-6,['rr.','rrr','rr.'],{r:'#4f9db0'})},g:[14,14,20]},
 fire:{n:'たき火',w:1,d:1,p:150,f(p){for(let i=0;i<9;i++){const a=i/9*6.283;p.blob(Math.cos(a)*8,6+Math.sin(a)*4,2.2,1.7,STONE,i)}p.line(-5,7,4,3,'#74492f',2);p.line(-4,3,5,7,'#8a5a3c',2);p.map(-4,-10,['....r....','...rr....','...rrr.r.','.r.roor..','.rrooorr.','rroooyorr','rooyyyoor','rooywyyor','.rywwyor.','..oyyyo..'],{r:'#ee5a36',o:'#fb9738',y:'#ffd552',w:'#fff6cf'})},g:[0,-3,34]},
 lantern:{n:'つるしランタン',w:1,d:1,p:100,f(p){p.rect(-5,-20,2,27,'#8a5a3c');p.rect(-5,-20,1,27,'#b17c50');p.rect(-4,-20,9,2,'#8a5a3c');p.rect(3,-18,1,3,'#4b4650');p.rect(1,-15,6,2,'#3f6d74');p.rect(1,-13,6,7,'#ffd552');p.rect(3,-12,2,5,'#fff6cf');p.rect(1,-6,6,2,'#3f6d74');p.ell(-4,7,3,1,'#74a04f')},g:[4,-10,24]},
 log:{n:'丸太ベンチ',w:1,d:1,p:80,f(p){p.box(.05,.3,2,.9,.4,6,WT,WL,WD);p.l3([.05,.7,5],[.95,.7,5],'#a4693f');p.l3([.1,.45,8],[.9,.45,8],'#c98d56');const[a,b]=p.pt(.95,.5,5);p.ell(a,b,2,3,'#f0cb93');p.set(a,b,'#a4693f')}},
 scope:{n:'天体望遠鏡',w:1,d:1,p:250,f(p){p.line(0,-6,-6,7,'#7d5238');p.line(0,-6,6,7,'#7d5238');p.line(0,-6,0,9,'#a4693f');for(let i=0;i<5;i++)p.line(-8,-3-i,8,-13-i,['#2f4a78','#3d62a0','#5583c4','#7ba7de','#5583c4'][i]);p.rect(7,-19,3,8,'#f2c14e');p.rect(-10,-6,2,3,'#f2c14e')}},
 mug:{n:'マグとテーブル',w:1,d:1,p:120,f(p){for(const[x,y]of[[.15,.85],[.85,.85],[.85,.15]]){const[a,b]=p.pt(x,y);p.rect(a,b-8,1,8,'#7d5238')}p.box(.08,.08,8,.84,.84,2,WT,WL,WD);p.rect(-4,-7,5,5,'#e2553c');p.rect(1,-6,1,3,'#e2553c');p.rect(-4,-7,5,1,'#5b3a2c');p.rect(-3,-11,1,2,'#fff');p.rect(-1,-12,1,3,'#fff');p.ell(5,-3,2,1,'#fff')}},
 // ---- 森の読書小屋
 cabin:{n:'森の読書小屋',w:2,d:2,p:800,f(p){p.box(.2,.2,0,1.6,1.6,20,'#c98d56','#d39a62','#a06a43');for(let z=4;z<20;z+=4){p.l3([.2,1.8,z],[1.8,1.8,z],'#b57e4b');p.l3([1.8,1.8,z],[1.8,.2,z],'#87563a')}
   p.p3([[.35,1.8,0],[.8,1.8,0],[.8,1.8,14],[.35,1.8,14]],'#4d7c5b');p.l3([.35,1.8,14],[.8,1.8,14],'#f3e6c8');const[k,l]=p.pt(.7,1.8,7);p.set(k,l,'#ffd552');
   p.p3([[1.05,1.8,6],[1.6,1.8,6],[1.6,1.8,15],[1.05,1.8,15]],'#fff0d0');p.p3([[1.12,1.8,7],[1.54,1.8,7],[1.54,1.8,14],[1.12,1.8,14]],'#ffd977');p.l3([1.33,1.8,7],[1.33,1.8,14],'#fff0d0');
   p.p3([[1.8,1.4,6],[1.8,.7,6],[1.8,.7,15],[1.8,1.4,15]],'#6b4433');['#e2553c','#f2c14e','#4f9db0','#77b05a','#c078b0'].forEach((c,i)=>{const[a,b]=p.pt(1.8,1.3-i*.12,7);p.rect(a,b-6+(i%2),1,6-(i%2),c)});
   p.gable(.2,.2,20,1.6,1.6,17,'#5f9a63','#b57e4b',.2);p.box(.45,.55,28,.26,.26,14,'#d9a08a','#c57b62','#9c5a4b');const[a,b]=p.pt(1.8,1,27);p.map(a-3,b-2,['ww.ww','wwbww','wwbww'],{w:'#fffaf0',b:'#c98d56'})},g:[-2,12,14]},
 tree:{n:'木もれ日の木',w:1,d:1,p:200,f(p){trunk(p,-1,7,14);p.blob(-6,-12,8,7,G,2);p.blob(6,-11,7,6,G,8);p.blob(0,-19,9,8,G,5)}},
 books:{n:'つみあげた本',w:1,d:1,p:80,f(p){[['#e2553c',0,.1],['#4f9db0',4,.18],['#f2c14e',8,.12],['#77b05a',12,.22]].forEach(([c,z,o])=>{p.box(o,.2,z,.7,.55,4,mul(c,1.1),c,'#fff6e0');p.l3([o+.7,.75,z],[o+.7,.2,z],mul(c,.7))})}},
 shroom:{n:'きのこの輪',w:1,d:1,p:50,f(p){for(const[x,y,r]of[[-6,2,3],[6,3,3],[0,8,4]]){p.rect(x-1,y-r,3,r+1,'#fff0dc');p.blob(x,y-r-1,r,r*.7,['#ff8d6e','#ea5b45','#d1402f','#a62f2c'],2);p.set(x-1,y-r-2,'#fff');p.set(x+2,y-r-1,'#fff')}}},
 shelf:{n:'野外の本だな',w:1,d:1,p:250,f(p){p.box(.05,.3,0,.9,.4,25,WT,'#8a5a3c','#74492f');const cs=['#e2553c','#f2c14e','#4f9db0','#fff0d0','#77b05a','#c078b0','#ee8a4a'];for(let r=0;r<3;r++){p.p3([[.1,.7,1+r*8],[.9,.7,1+r*8],[.9,.7,8+r*8],[.1,.7,8+r*8]],'#5a3829');for(let i=0;i<8;i++){const[a,b]=p.pt(.15+i*.09,.7,1+r*8);p.rect(a,b-5-(i*r%2),1,5+(i*r%2),cs[(i+r*3)%7])}p.l3([.05,.7,r*8+8],[.95,.7,r*8+8],WL)}}},
 chair:{n:'ひだまりチェア',w:1,d:1,p:150,f(p){p.box(.15,.15,0,.7,.7,6,'#79b0a4','#4d8a83','#376a68');p.box(.15,.15,6,.2,.7,13,'#8fc4b5','#5f9d93','#437c78');p.box(.35,.15,6,.5,.14,5,'#8fc4b5','#5f9d93','#437c78');p.box(.35,.71,4,.5,.14,7,'#8fc4b5','#5f9d93','#437c78');p.map(1,-3,['www','wrw'],{w:'#fff6e0',r:'#e2553c'})}},
 // ---- 雪の街
 snowhouse:{n:'雪の街の家',w:2,d:2,p:800,f(p){p.box(.25,.25,0,1.5,1.5,22,'#7a9cc4','#86aad0','#5d7fae');p.p3([[.4,1.75,0],[.8,1.75,0],[.8,1.75,14],[.4,1.75,14]],'#8a4a48');for(const f of[z=>[[1.05,1.75,z],[1.5,1.75,z],[1.5,1.75,z+9],[1.05,1.75,z+9]],z=>[[1.75,1.5,z],[1.75,1.1,z],[1.75,1.1,z+9],[1.75,1.5,z+9]],z=>[[1.75,.85,z],[1.75,.45,z],[1.75,.45,z+9],[1.75,.85,z+9]]])p.p3(f(6),'#ffd977');p.l3([1.27,1.75,6],[1.27,1.75,15],'#fff');p.l3([1.05,1.75,5],[1.5,1.75,5],'#fff');
   p.gable(.25,.25,22,1.5,1.5,18,'#eef6fc','#6d90bd',.2);const[a,b]=p.pt(1.75,1,29);p.ell(a,b,2,3,'#ffd977');for(let i=0;i<10;i++){const[c,d]=p.pt(.05+i*.2,1.95,19);p.rect(c,d,1,1+i%3,'#cfe2f0')}p.box(.5,.55,31,.26,.26,12,'#fff','#b5695c','#8a4a48');const[k,l]=p.pt(.6,1.8,12);p.ell(k,l,2,2,'#4f9450');p.set(k,l+2,'#e2553c')},g:[8,10,14]},
 snowman:{n:'ゆきだるま',w:1,d:1,p:100,f(p){p.blob(0,3,7,6,SNOW,20);p.blob(0,-7,5.4,5,SNOW,20);p.rect(-5,-4,11,2,'#e2553c');p.rect(2,-3,2,5,'#c23c30');p.set(-2,-8,'#3a2f3a');p.set(2,-8,'#3a2f3a');p.rect(0,-7,3,1,'#f28a3d');p.rect(-5,-12,11,1,'#3d4766');p.rect(-3,-17,7,5,'#4d5a80');p.rect(-3,-13,7,1,'#f2c14e');p.set(0,1,'#3a2f3a');p.set(0,4,'#3a2f3a')}},
 fir:{n:'雪のもみの木',w:1,d:1,p:200,f(p){p.rect(-1,3,3,5,'#74492f');for(const[y,w]of[[4,10],[-3,8],[-10,6]])p.poly([[-w,y],[w+1,y],[1,y-13],[0,-13+y]],(x,Y)=>Y<y-7||((x*5+Y*3)&7)==0?(x<1?'#ffffff':'#cfe2f0'):x<0?'#4d9478':'#33705f');p.map(-1,-26,['.y.','yyy','.y.'],{y:'#ffd552'});p.set(-4,0,'#e2553c');p.set(4,1,'#ffd552');p.set(2,-6,'#e2553c')}},
 lamp:{n:'街かどのガス灯',w:1,d:1,p:150,f(p){p.cyl(0,6,4,2,'#fff','#4d5a80');p.rect(0,-15,2,20,'#4d5a80');p.rect(0,-15,1,20,'#7284ab');p.rect(-3,-23,7,8,'#ffe27a');p.rect(-1,-22,3,6,'#fff6cf');p.rect(-3,-23,1,8,'#4d5a80');p.rect(3,-23,1,8,'#4d5a80');p.rect(-4,-15,9,1,'#4d5a80');p.poly([[-5,-23],[6,-23],[2,-28],[-1,-28]],'#fff')},g:[0,-18,26]},
 sled:{n:'木のそり',w:1,d:1,p:100,f(p){p.l3([0,.3,1],[1,.3,1],'#a93430');p.box(.1,.25,4,.75,.5,2,WT,WL,WD);p.l3([0,.8,1],[1,.8,1],'#e2553c',2);const[a,b]=p.pt(1,.8,1);p.rect(a,b-4,2,4,'#e2553c');p.box(.25,.3,6,.35,.35,7,'#79b0a4','#4d8a83','#376a68');p.l3([.42,.65,6],[.42,.65,13],'#ffd552')}},
 gift:{n:'おくりもの',w:1,d:1,p:80,f(p){p.box(.18,.18,0,.64,.64,10,'#f58a63','#e2553c','#a93430');p.l3([.5,.82,0],[.5,.82,10],'#ffe9a8',2);p.l3([.82,.5,0],[.82,.5,10],'#f2c14e',2);p.map(-4,-9,['yy...yy','y.yyy.y','.yyyyy.','...y...'],{y:'#ffd552'})}},
 cooler:{n:'クーラーボックス',w:1,d:1,p:80,f(p){p.box(.12,.2,0,.76,.6,8,'#5aa9c4','#3f86a8','#2f6785');p.box(.08,.16,8,.84,.68,3,'#ffffff','#eef3f5','#c3d2da');p.l3([.35,.84,9],[.65,.84,9],'#5b6b78')}},
 pot:{n:'野外なべ',w:1,d:1,p:120,f(p){p.line(-8,8,0,-14,'#7d5238',1);p.line(8,8,0,-14,'#7d5238',1);p.line(0,3,0,-14,'#a4693f',1);p.map(-3,1,['..o..o.','.oyoyo.','oyywyyo','.oyyyo.'],{o:'#fb7a34',y:'#ffd552',w:'#fff6cf'});p.ell(0,-3,6,4,'#4b4650');p.ell(0,-6,6,2,'#6a6370');p.ell(0,-6,4,1,'#e8a04a');p.set(-2,-6,'#fff0d0');p.set(2,-6,'#77b05a');p.set(-2,-11,'#fff');p.set(3,-10,'#fff')},g:[0,2,22]},
 stump:{n:'切り株とおの',w:1,d:1,p:60,f(p){p.cyl(-1,6,6,6,'#e2b077','#a4693f');p.ell(-1,0,4,2,'#f0cb93');p.ell(-1,0,2,1,'#c98d56');p.line(1,-1,8,-12,'#b17c50',2);p.poly([[-2,-4],[4,-1],[1,2],[-3,0]],'#b9c4cc');p.line(-3,0,0,2,'#eef3f5')}},
 canoe:{n:'カヌー',w:2,d:1,p:200,f(p){p.p3([[-.05,.5,8],[.3,.16,5],[1.7,.16,5],[2.05,.5,8],[1.7,.84,5],[.3,.84,5]],'#7d4e33');p.p3([[-.05,.5,8],[.3,.84,5],[1.7,.84,5],[2.05,.5,8],[1.7,.84,0],[.3,.84,0]],'#e2553c');p.l3([.3,.84,5],[1.7,.84,5],'#ffd9a0');p.l3([-.05,.5,8],[.3,.84,5],'#ffd9a0');p.l3([1.7,.84,5],[2.05,.5,8],'#ffd9a0');p.l3([.3,.84,2],[1.7,.84,2],'#fff0d0');for(const x of[.6,1.3])p.p3([[x,.2,5],[x+.16,.2,5],[x+.16,.8,5],[x,.8,5]],'#d39a62')}},
 van:{n:'キャンプカー',w:2,d:1,p:600,f(p){p.box(.02,.1,4,1.95,.82,10,'#7ab8b0','#58a097','#3f7d78');p.box(.05,.12,14,1.62,.78,11,'#fffaf0','#fff3dc','#dccdac');p.p3([[1.67,.12,14],[1.97,.12,14],[1.67,.12,24]],'#8fd0dc');p.p3([[1.97,.9,14],[1.97,.12,14],[1.67,.12,24],[1.67,.9,24]],'#8fd0dc');p.p3([[1.67,.9,14],[1.97,.9,14],[1.67,.9,24]],'#dccdac');for(const x of[.22,.72,1.2])p.p3([[x,.9,16],[x+.34,.9,16],[x+.34,.9,22],[x,.9,22]],'#ffe39a');p.l3([.02,.92,9],[1.97,.92,9],'#fff3dc',1);for(const x of[.38,1.55]){const[a,b]=p.pt(x,.92,3);p.ell(a,b,3,4,'#3a3340');p.ell(a,b,1,1,'#d8d8e0')}for(const y of[.78,.28]){const[a,b]=p.pt(1.97,y,9);p.rect(a-1,b-1,2,3,'#fff3a8')}p.box(.3,.3,25,.9,.4,3,'#e2553c','#c23c30','#8f342c')},g:[2,2,18]},
 post:{n:'木のポスト',w:1,d:1,p:80,f(p){p.rect(-1,-6,2,13,'#8a5a3c');p.rect(-1,-6,1,13,'#b17c50');p.box(.2,.25,12,.6,.5,8,'#f0644c','#d9493a','#a62f2c');const[a,b]=p.pt(.5,.75,17);p.rect(a-2,b,4,1,'#5a2a2a');p.rect(a-1,b+2,3,2,'#fff6e0');p.rect(7,-19,1,6,'#fff6e0');p.rect(8,-19,3,3,'#ffd552')}},
 nest:{n:'ことりの巣箱',w:1,d:1,p:100,f(p){p.rect(-1,-8,2,15,'#8a5a3c');p.rect(-1,-8,1,15,'#b17c50');p.box(.25,.25,14,.5,.5,10,'#d9a56a','#d39a62','#a06a43');p.gable(.25,.25,24,.5,.5,7,'#5b8fc7','#b57e4b',.12);const[a,b]=p.pt(.5,.75,19);p.ell(a,b,1,1,'#4a2f24');p.map(2,-9,['.bb','ybb'],{b:'#5a97d6',y:'#f2a03d'})}},
 flowers:{n:'花だん',w:1,d:1,p:50,f(p){p.box(.05,.05,0,.9,.9,3,'#8f6a48','#c98d56','#a06a43');const c=['#ff8fa8','#ffd552','#ffffff','#c78fe0','#ff9a5a'];let k=0;for(let i=0;i<4;i++)for(let j=0;j<4;j++){const[a,b]=p.pt(.17+i*.22,.17+j*.22,3);p.rect(a,b-2,1,3,'#4f9450');p.rect(a-1,b-3,2,2,c[(k++*3+i)%5]);p.set(a+1,b-1,'#7cb85a')}}},
 fence:{n:'白いさく',w:1,d:1,p:50,f(p){for(let i=0;i<5;i++){const[a,b]=p.pt(.08+i*.21,.5);p.rect(a-1,b-9,2,9,'#fffaf0');p.rect(a,b-9,1,9,'#dccdb8');p.set(a-1,b-10,'#fffaf0')}p.l3([0,.5,3],[1,.5,3],'#efe4d2');p.l3([0,.5,7],[1,.5,7],'#fffaf0')}},
 igloo:{n:'かまくら',w:2,d:2,p:600,f(p){p.blob(0,12,20,10,['#ffffff','#eef6fc','#dbe9f5','#b9d0e4'],20);for(let y=-15;y<=14;y++){const w=y<0?Math.sqrt(Math.max(0,1-(y/16)**2))*19:19-Math.max(0,y-10)*1.2;for(let x=-w;x<=w;x++){const s=x/19*.55+(y+14)/30*.5;p.set(x,y,s<-.15?'#ffffff':s<.3?'#eef6fc':s<.62?'#d3e4f2':'#b3cbe1')}}for(const[y,o]of[[-6,3],[1,0],[8,3]])for(let x=-15+o;x<16;x+=7)p.line(x,y,x+3,y,'#c3d8ea');p.ell(7,13,6,7,'#b3cbe1');p.ell(7,14,4,6,'#7d5a4a');p.ell(7,16,3,4,'#ffcf6a');p.rect(6,14,2,3,'#fff6cf')},g:[7,15,24]},
 rink:{n:'スケートの池',w:2,d:2,p:300,f(p){for(let i=0;i<18;i++){const a=i/18*6.283;p.blob(Math.cos(a)*19,12+Math.sin(a)*9,4,2.6,SNOW,i)}p.ell(0,12,16,7,'#a9d6ec');p.ell(0,12,14,6,'#c4e6f5');p.line(-9,10,-2,14,'#ffffff');p.line(1,8,9,13,'#ffffff');p.line(-4,8,2,16,'#9fcbe2');p.map(3,6,['.rr.','.kk.','rrrr','.bb.','.bb.','w..w'],{r:'#e2553c',k:'#ffdcc0',b:'#4d5a80',w:'#5b6b8c'})}},
 snowtree:{n:'霧氷の木',w:1,d:1,p:200,f(p){p.rect(-1,-8,3,15,'#8a7a86');p.rect(-1,-8,1,15,'#b3a5ae');p.line(0,-4,-6,-10,'#8a7a86',2);p.line(1,-6,7,-11,'#8a7a86',2);const S=['#ffffff','#e6f1fb','#c5dcf2','#9fbfe0'];p.blob(-6,-12,8,6,S,3);p.blob(7,-13,7,6,S,6);p.blob(0,-19,9,7,S,9);p.ell(0,7,5,1,'#ffffff')}},
 cocoa:{n:'ココアの屋台',w:2,d:1,p:250,f(p){p.box(.1,.15,0,1.8,.7,11,'#fff6e6','#6d90bd','#4f6f9c');p.p3([[.25,.85,11],[1.75,.85,11],[1.75,.85,20],[.25,.85,20]],'#3d4766');for(const x of[.5,.9,1.3]){const[a,b]=p.pt(x,.85,11);p.rect(a-1,b-4,3,4,'#e2553c');p.rect(a-1,b-4,3,1,'#6b4433');p.set(a,b-6,'#ffffff')}for(const x of[.1,1.9])p.l3([x,.85,0],[x,.85,22],'#4d5a80',2);p.box(.1,.1,20,1.8,.2,3,WT,WL,WD);for(let i=0;i<8;i++){const u=i*.25;p.p3([[u,.1,31],[u+.25,.1,31],[u+.25,1.1,21],[u,1.1,21]],i%2?'#ffffff':'#7fa6d6');p.p3([[u,1.1,21],[u+.25,1.1,21],[u+.25,1.1,18],[u,1.1,18]],i%2?'#dbe9f5':'#5d83b6')}p.p3([[2,1.1,21],[2,.1,31],[2,.1,21]],'#4a6a98')},g:[2,2,18]},
 bench:{n:'雪のベンチ',w:1,d:1,p:80,f(p){for(const x of[.12,.85]){const[a,b]=p.pt(x,.72);p.rect(a,b-5,1,5,'#4d5a80')}p.box(.05,.4,5,.9,.36,2,'#ffffff',WL,WD);p.box(.05,.28,7,.9,.1,9,'#ffffff',WL,WD);p.l3([.05,.38,11],[.95,.38,11],'#a4693f')}},
 // ---- 道のもの
 shop:{n:'くだものの市場',w:2,d:1,p:250,f(p){p.box(.1,.15,0,1.8,.7,11,'#f3e6c8','#c98d56','#a06a43');p.p3([[.25,.85,11],[1.75,.85,11],[1.75,.85,20],[.25,.85,20]],'#5a3829');['#e2553c','#f2c14e','#77b05a','#4f9db0','#c078b0'].forEach((c,i)=>{const[a,b]=p.pt(.45+i*.27,.85,12);p.blob(a,b-1,2,2,[mul(c,1.2),c,c,mul(c,.8)],i)});for(const x of[.1,1.9]){p.l3([x,.85,0],[x,.85,22],'#7d5238',2)}p.box(.1,.1,20,1.8,.2,3,WT,WL,WD);
   for(let i=0;i<8;i++){const u=.0+i*.25;p.p3([[u,.1,31],[u+.25,.1,31],[u+.25,1.1,21],[u,1.1,21]],i%2?'#fff6e6':'#e2553c');p.p3([[u,1.1,21],[u+.25,1.1,21],[u+.25,1.1,18],[u,1.1,18]],i%2?'#e0d3bd':'#b83e30')}p.p3([[2,1.1,21],[2,.1,31],[2,.1,21]],'#8f342c')}},
 // ---- おまけ
 cat:{n:'三毛ねこ',w:1,d:1,f(p){p.map(-7,-6,['.o......b.....','.oo....bb.....','.ooowwbbb.....','.owwwwwbb.....','.wkwwwkww.....','.pwwnwwpw...o.','..wwwwww....oo','..wwwwwwoo...o','.wwwwwwwooo.oo','.wwbbwwwwoooo.','.wwbbwwwwww...','.ww.ww.www....'],{o:'#f0a04b',b:'#5b4a4a',w:'#fffaf0',k:'#3a2f3a',p:'#ffb4bd',n:'#ee7d86'})}},
 rabbit:{n:'雪うさぎ',w:1,d:1,f(p){p.map(-6,-5,['..w..w.....','..wp.wp....','..wp.wp....','..wwwww....','.wkwwkww...','.wwwnwwwww.','.pwwwwwwwww','..wwwwwwwww','..wwwwwwwss','..ww.ww.ss.'],{w:'#ffffff',p:'#ffb4bd',k:'#c23c4a',n:'#ee7d86',s:'#cfe2f0'})}},
 bird:{n:'青い小鳥',w:1,d:1,f(p){p.map(-4,-1,['..bbb...','.bkbbb..','ybbbbbb.','.wwbbbbb','.wwwbb.b','..y.y...'],{b:'#5a97d6',k:'#2b2622',y:'#f2a03d',w:'#fff6e0'})}},
 shiba:{n:'しばいぬ',w:1,d:1,f(p){p.map(-7,-6,['.o....o.......','.oo..oo.......','.oooooo....oo.','.okook o...owo'.replace(' ','o'),'.wwnwwo....oo.','.pwwwpo...oo..','..rrrroooooo..','..wwwoooooooo.','..wwwoooooooo.','..wwoooowwooo.','..ww.oo..w.oo.','..ww.ww..w.ww.'],{o:'#e39a4c',w:'#fff6e6',k:'#3a2f3a',n:'#3a2f3a',p:'#ffb4a0',r:'#d9493a'})}},
};

/** さんぽの車。back=true で後ろ姿（奥に向かって進むとき） */
export function drawCar(p,back){const C='#f7c948';p.box(-.12,.2,3,1.24,.62,6,'#ffe08a',C,'#d29a2c');p.box(back?.3:.1,.26,9,.72,.5,7,'#fff3d0','#8fd0dc','#5aa2b8');p.box(back?.28:.08,.24,15,.76,.54,2,'#fffaf0','#f3e6c8','#d9c49c');for(const x of[.1,.86]){const[a,b]=p.pt(x,.84,3);p.ell(a,b,2,3,'#3a3340');p.set(a,b,'#d8d8e0')}for(const y of[.68,.34]){const[a,b]=p.pt(1.12,y,6);p.rect(a,b-1,2,2,back?'#e2553c':'#fffbe0')}p.l3([back?.66:.46,.76,9],[back?.66:.46,.76,15],'#fffaf0');p.map(-3,-15,['o.b','www'],{o:'#f0a04b',b:'#5b4a4a',w:'#fffaf0'})}

export const THEMES={
 wa:{n:'和の庭',s:'和',sky:'sunset',items:['tea','torii','pond','bridge','sakura','momiji','matsu','wagasa','toro','bamboo','steps']},
 camp:{n:'夜のキャンプ',s:'キャンプ',sky:'night',items:['tent','van','scope','canoe','fire','pot','mug','lantern','log','cooler','stump']},
 forest:{n:'森の読書小屋',s:'森',sky:'morning',items:['cabin','shop','shelf','tree','chair','nest','books','post','flowers','fence','shroom']},
 snow:{n:'雪の街',s:'雪',sky:'snowfall',items:['snowhouse','igloo','rink','cocoa','fir','snowtree','lamp','snowman','sled','bench','gift']},
};
export const FRIENDS=['cat','rabbit','bird','shiba'];
export const themeOf=(id)=>Object.keys(THEMES).find((t)=>THEMES[t].items.includes(id))||null;

// ---------- 描いた絵を canvas にして使い回す ----------
export function toCanvas(p){const c=document.createElement('canvas');c.width=p.w;c.height=p.h;const x=c.getContext('2d'),im=x.createImageData(p.w,p.h);p.b.forEach((v,i)=>{if(v){const r=hex(v);im.data[i*4]=r[0];im.data[i*4+1]=r[1];im.data[i*4+2]=r[2];im.data[i*4+3]=255}});x.putImageData(im,0,0);return c}
const bufs={},cvs={},urls={};
export const SOX=38,SOY=56;
/** アイテムの絵（flip で左右反転＝向きの変更） */
export function spritePx(id,flip){const k=id+(flip?'!':'');if(bufs[k])return bufs[k];if(flip){const s=spritePx(id),p=new Px(s.w,s.h,s.ox,s.oy);for(let y=0;y<p.h;y++)for(let x=0;x<p.w;x++){const X=2*p.ox-1-x;if(X>=0&&X<p.w)p.b[y*p.w+x]=s.b[y*p.w+X]}return bufs[k]=p}const p=new Px(76,88,SOX,SOY);if(id==='car')drawCar(p,false);else if(id==='carback')drawCar(p,true);else SP[id].f(p);return bufs[k]=p.outline()}
export function spriteCanvas(id,flip){const k=id+(flip?'!':'');return cvs[k]||(cvs[k]=toCanvas(spritePx(id,flip)))}
function crop(p){let a=1e9,b=1e9,c=0,d=0;p.b.forEach((v,i)=>{if(v){const x=i%p.w,y=(i/p.w)|0;a=Math.min(a,x);b=Math.min(b,y);c=Math.max(c,x);d=Math.max(d,y)}});const q=new Px(c-a+1,d-b+1,0,0);for(let y=b;y<=d;y++)for(let x=a;x<=c;x++)q.b[(y-b)*q.w+x-a]=p.b[y*p.w+x];return q}
function coinPx(){const p=new Px(18,18,8.5,8.5);p.ell(0,0,7,7,'#d99427');p.ell(0,-.5,6,6,'#ffcf4a');p.ell(0,0,5,5,'#ffdc6e');p.line(-3,-5,1,-6,'#fff3bd');p.rect(-3,-2,1,2,'#7a4a24');p.rect(2,-2,1,2,'#7a4a24');p.set(-4,1,'#ff9f86');p.set(3,1,'#ff9f86');p.set(-1,1,'#7a4a24');p.set(0,1,'#7a4a24');return p.outline()}
function cloudPx(){const c=new Px(46,18,23,12);c.ell(-9,0,9,4,'#ffffff');c.ell(8,1,11,4,'#ffffff');c.ell(0,-3,9,6,'#ffffff');c.rect(-17,2,34,2,'#e4f1f7');return c}
/** HTML に置く用の <img>。scale は1ドットの大きさ(px)、max を超えるときは縮める */
export function iconHTML(id,scale=2,max=999){if(!urls[id]){const p=crop(id==='coin'?coinPx():id==='cloud'?cloudPx():spritePx(id));urls[id]={u:toCanvas(p).toDataURL(),w:p.w,h:p.h}}const o=urls[id],k=Math.min(scale,max/o.w,max/o.h);return `<img class="px" src="${o.u}" width="${Math.round(o.w*k)}" height="${Math.round(o.h*k)}" alt="" draggable="false">`}
