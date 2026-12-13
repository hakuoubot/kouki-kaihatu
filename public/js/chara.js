// StudyNest のキャラ（2頭身・パーツの組み合わせ）を Canvas 2D で描く。
// キャラデモ（chara_motion）で調整した見た目をそのまま使っています。ブラウザとサーバー（入力チェック）の両方で読みこみます。
//   Chara.drawChar(ctx, pose, ch) : 足もとが (0,0)、上がマイナス。頭のてっぺんは約 -83
//   Chara.pose(state, t, opts)    : state = 'stand' | 'walk' | 'sit' のポーズ
//   Chara.normalize(obj)          : 選べる値だけにそろえる（ちがう値は初期値に）
//   Chara.SCHEMA                  : キャラ作成画面のタブと選択肢（こものは無し。こもの・ふくはガチャで手に入れる）
//   Chara.ITEMS                   : ガチャで出るきせかえ（cat: 'fuku' | 'komono'）。ch.acc / ch.outfit に key を入れると着る
(function (root) {
const OL='#3A2620', LW=1.9;
function mixc(a,b,t){const p=h=>{const n=parseInt(h.slice(1),16);return[n>>16,n>>8&255,n&255];};const A=p(a),B=p(b);return '#'+A.map((v,i)=>Math.round(v+(B[i]-v)*t).toString(16).padStart(2,'0')).join('');}
function shaved(ch){return mixc(ch.skin,ch.hair,0.3);} // shaved sides of a mohawk
function shade(hex,k){const n=parseInt(hex.slice(1),16);let r=n>>16,g=n>>8&255,b=n&255;const f=v=>Math.max(0,Math.min(255,Math.round(k<0?v*(1+k):v+(255-v)*k)));return '#'+[f(r),f(g),f(b)].map(v=>v.toString(16).padStart(2,'0')).join('');}
const SKINS=[['#FFE6D2','うすめ'],['#F6D2B4','ふつう'],['#DDAA82','こんがり']];
const PAL={
  hair:['#2E2C3C','#5A3626','#8A5A3C','#C86A3C','#E8B85A','#54406A','#3E5E8C','#E58FA8'],
  eye:['#3B6FD8','#2FA7C8','#8A4421','#3E9B5F','#8C4FB0','#D0567E','#2E2C3C'],
  top:['#4A78B8','#272A35','#27375F','#3E8F6E','#B04A4A','#E8E2D6','#E58FA8','#F2B33D'],
  bottom:['#8C90A6','#27375F','#272A35','#6E4A3A','#3E8F6E','#B04A4A'],
  sock:['#2E3550','#FFFFFF','#272A35','#B04A4A']
};
const PRESETS=[
 {id:'haruka',name:'はるか',style:'bob',hair:'#C86A3C',eyeShape:'anime',eye:'#8A4421',mouth:'open',skin:'#FFE6D2',top:'blazer',topC:'#4A78B8',bottom:'plaid',bottomC:'#8C90A6',sock:'#2E3550',acc:'none'},
 {id:'sota',name:'そうた',style:'spiky',hair:'#2E2C3C',eyeShape:'dot',eye:'#2E2C3C',mouth:'grin',skin:'#F6D2B4',top:'gakuran',topC:'#272A35',bottom:'pants',bottomC:'#272A35',sock:'#272A35',acc:'none'},
 {id:'mio',name:'みお',style:'twin',hair:'#54406A',eyeShape:'anime',eye:'#3B6FD8',mouth:'small',skin:'#FFE6D2',top:'sailor',topC:'#27375F',bottom:'skirt',bottomC:'#27375F',sock:'#FFFFFF',acc:'none'}
];
function fs(c,fill){c.fillStyle=fill;c.fill();c.strokeStyle=OL;c.lineWidth=LW;c.lineJoin='round';c.lineCap='round';c.stroke();}
function rr(c,x,y,w,h,r){c.beginPath();c.moveTo(x+r,y);c.arcTo(x+w,y,x+w,y+h,r);c.arcTo(x+w,y+h,x,y+h,r);c.arcTo(x,y+h,x,y,r);c.arcTo(x,y,x+w,y,r);c.closePath();}
function ell(c,x,y,rx,ry,rot){c.beginPath();c.ellipse(x,y,rx,ry,rot||0,0,Math.PI*2);}
function ln(c,pts,col,w){c.beginPath();c.moveTo(pts[0][0],pts[0][1]);for(let i=1;i<pts.length;i++)c.lineTo(pts[i][0],pts[i][1]);c.strokeStyle=col;c.lineWidth=w||1;c.lineCap='round';c.lineJoin='round';c.stroke();}
const skirtish=ch=>ch.bottom!=='pants';

/* ---------- character parts (local px) ---------- */
function drawLeg(c,ch){
  if(skirtish(ch)){rr(c,-3.4,-1,6.8,14,3);fs(c,ch.skin);rr(c,-3.4,5,6.8,8.5,2.5);fs(c,ch.sock);}
  else{rr(c,-3.8,-1,7.6,14.5,3);fs(c,ch.bottomC);}
  ell(c,1.6,13.8,5.4,3.3);fs(c,ch.top==='jersey'?'#F4F4F4':'#5A3424');
}
function drawArm(c,ch){
  const d=shade(ch.topC,-0.25);
  const base=ch.top==='vest'||ch.top==='border'?'#F7F7F4':ch.topC;
  if(ch.top==='idol'){ell(c,0,1,5.2,4.6);fs(c,'#FFFFFF');}
  rr(c,-3.3,-2,6.6,14,3.2);fs(c,base);
  if(ch.top==='border')[1.5,5,8.5].forEach(y=>ln(c,[[-3,y],[3,y]],ch.topC,1.5));
  if(ch.top==='cardigan'||ch.top==='pajama'||ch.top==='robe')ln(c,[[-3,9.6],[3,9.6]],ch.top==='robe'?'#E8C25A':ch.top==='pajama'?'#FFFFFF':d,1.6);
  if(ch.top==='happi'){rr(c,-4.6,-2,9.2,11,3);fs(c,ch.topC);ln(c,[[-4.2,8.6],[4.2,8.6]],'#FFFFFF',1.3);}
  if(ch.top==='sailor')ln(c,[[-3,9.5],[3,9.5]],'#FFFFFF',1.4);
  if(ch.top==='blazer'||ch.top==='hoodie')ln(c,[[-3,9.8],[3,9.8]],d,1.6);
  if(ch.top==='gakuran'){ell(c,1.6,9.6,0.9,0.9);c.fillStyle='#E8C25A';c.fill();}
  if(ch.top==='jersey'){ln(c,[[-1.2,-1],[-1.2,10]],'#FFFFFF',1.3);ln(c,[[1.2,-1],[1.2,10]],'#FFFFFF',1.3);}
  ell(c,0,14.6,3.7,3.7);fs(c,ch.skin);
}
function torsoPath(c){c.beginPath();c.moveTo(-10,1);c.lineTo(10,1);c.quadraticCurveTo(10.6,-11,8.6,-22.5);c.lineTo(-8.6,-22.5);c.quadraticCurveTo(-10.6,-11,-10,1);c.closePath();}
function star(c,x,y,r){c.beginPath();for(let i=0;i<10;i++){const a=-Math.PI/2+i*Math.PI/5,q=i%2?r*0.45:r;c.lineTo(x+Math.cos(a)*q,y+Math.sin(a)*q);}c.closePath();}
function drawTorso(c,ch){ // origin hip, up negative
  const d=shade(ch.topC,-0.25), light=shade(ch.topC,0.5)==='#ffffff';
  if(!skirtish(ch)){rr(c,-10,-3,20,5,2);fs(c,ch.bottomC);}
  if(ch.top==='hoodie'){ell(c,0,-22,10.5,4.5);fs(c,d);}
  c.beginPath();c.moveTo(-10,1);c.lineTo(10,1);c.quadraticCurveTo(10.6,-11,8.6,-22.5);c.lineTo(-8.6,-22.5);c.quadraticCurveTo(-10.6,-11,-10,1);c.closePath();fs(c,ch.topC);
  if(ch.top==='blazer'){
    c.beginPath();c.moveTo(-5.5,-22.5);c.lineTo(0,-12);c.lineTo(5.5,-22.5);c.closePath();fs(c,'#FFFFFF');
    c.beginPath();c.moveTo(0,-17.5);c.lineTo(-4.5,-20.5);c.lineTo(-4.5,-14.5);c.closePath();fs(c,'#E5534B');
    c.beginPath();c.moveTo(0,-17.5);c.lineTo(4.5,-20.5);c.lineTo(4.5,-14.5);c.closePath();fs(c,'#E5534B');
    ln(c,[[-8,-8],[-4,-8]],d,1.4);ln(c,[[4,-8],[8,-8]],d,1.4);
    [-6,-2.5].forEach(y=>{ell(c,0,y,1.1,1.1);c.fillStyle=OL;c.fill();});
  } else if(ch.top==='gakuran'){
    rr(c,-5,-25,10,4,1.5);fs(c,d);ln(c,[[-4.2,-24.6],[4.2,-24.6]],'#FFFFFF',1.1);
    ln(c,[[0,-21],[0,0]],d,1.2);
    [-18,-12,-6].forEach(y=>{ell(c,0,y,1.5,1.5);fs(c,'#E8C25A');});
  } else if(ch.top==='sailor'){
    c.beginPath();c.moveTo(-9.5,-22.5);c.lineTo(-11,-15);c.lineTo(-5,-13);c.lineTo(0,-9);c.lineTo(5,-13);c.lineTo(11,-15);c.lineTo(9.5,-22.5);c.closePath();fs(c,ch.topC);
    ln(c,[[-9.6,-16],[-5,-14.4],[0,-10.8],[5,-14.4],[9.6,-16]],'#FFFFFF',1.2);
    c.beginPath();c.moveTo(-4,-12.5);c.lineTo(4,-12.5);c.lineTo(0,-5);c.closePath();fs(c,'#78CDE6');
    c.beginPath();c.moveTo(-5,-22.5);c.lineTo(0,-14);c.lineTo(5,-22.5);c.closePath();fs(c,'#FFFFFF');
  } else if(ch.top==='hoodie'){
    ln(c,[[-2.5,-21],[-3,-13]],'#FFFFFF',1.3);ln(c,[[2.5,-21],[3,-13]],'#FFFFFF',1.3);
    c.beginPath();c.moveTo(-6,-1);c.lineTo(-5,-7);c.lineTo(5,-7);c.lineTo(6,-1);c.strokeStyle=d;c.lineWidth=1.4;c.stroke();
  } else if(ch.top==='jersey'){
    c.beginPath();c.moveTo(-5,-22.5);c.lineTo(0,-17);c.lineTo(5,-22.5);c.closePath();fs(c,'#FFFFFF');
    ln(c,[[0,-17],[0,0]],light?OL:'#FFFFFF',1.2);
  }
  else if(ch.top==='cardigan'){
    c.beginPath();c.moveTo(-5,-22.5);c.lineTo(0,-13);c.lineTo(5,-22.5);c.closePath();fs(c,'#FFFFFF');
    ln(c,[[-4.6,-22],[0,-13],[0,0]],d,1.3);ln(c,[[4.6,-22],[0,-13]],d,1.3);
    [-10,-5.5,-1].forEach(y=>{ell(c,-1.8,y,1.1,1.1);c.fillStyle='#FFFFFF';c.fill();c.strokeStyle=OL;c.lineWidth=0.8;c.stroke();});
    ln(c,[[-9.6,-2],[9.6,-2]],d,1.4);
  } else if(ch.top==='border'){
    c.save();torsoPath(c);c.clip();c.fillStyle='#F7F7F4';c.fillRect(-12,-24,24,26);
    [-19,-14,-9,-4].forEach(y=>{c.fillStyle=ch.topC;c.fillRect(-12,y,24,2.4);});c.restore();
    torsoPath(c);c.strokeStyle=OL;c.lineWidth=LW;c.stroke();
    c.beginPath();c.arc(0,-22.5,4.5,0,Math.PI);c.strokeStyle=OL;c.lineWidth=1.2;c.stroke();
  } else if(ch.top==='vest'){
    c.save();torsoPath(c);c.clip();c.fillStyle='#F7F7F4';c.fillRect(-12,-24,24,26);c.restore();torsoPath(c);c.strokeStyle=OL;c.lineWidth=LW;c.stroke();
    c.beginPath();c.moveTo(-9.4,-17);c.lineTo(-6,-22.5);c.lineTo(0,-11);c.lineTo(6,-22.5);c.lineTo(9.4,-17);c.quadraticCurveTo(10.6,-8,10,1);c.lineTo(-10,1);c.quadraticCurveTo(-10.6,-8,-9.4,-17);c.closePath();fs(c,ch.topC);
    for(let y=-14;y<=-2;y+=3)ln(c,[[-8,y],[-3,y]],d,0.8),ln(c,[[3,y],[8,y]],d,0.8);
    c.beginPath();c.moveTo(-1.6,-21);c.lineTo(1.6,-21);c.lineTo(1.2,-13);c.lineTo(0,-11.5);c.lineTo(-1.2,-13);c.closePath();fs(c,'#B04A4A');
  } else if(ch.top==='pajama'){
    c.beginPath();c.moveTo(-6,-22.5);c.lineTo(0,-14);c.lineTo(6,-22.5);c.strokeStyle='#FFFFFF';c.lineWidth=1.8;c.stroke();
    ln(c,[[0,-14],[0,0]],'#FFFFFF',1.2);ln(c,[[-9.8,-1],[9.8,-1]],'#FFFFFF',1.4);
    rr(c,3,-10,5,5,1);c.strokeStyle='#FFFFFF';c.lineWidth=1;c.stroke();
    c.fillStyle='#FFF3B0';[[-6,-17],[-4,-7],[5,-17.5]].forEach(([x,y])=>{star(c,x,y,1.8);c.fill();});
  } else if(ch.top==='happi'){
    c.beginPath();c.moveTo(-6.5,-22.5);c.lineTo(-1,-3);c.lineTo(1,-3);c.lineTo(6.5,-22.5);c.lineTo(3.5,-22.5);c.lineTo(0,-8);c.lineTo(-3.5,-22.5);c.closePath();fs(c,'#FFFFFF');
    rr(c,-10.2,-6.5,20.4,4.5,1.5);fs(c,'#C83C3C');
    c.fillStyle='#FFFFFF';[[-7,-14],[6.5,-15],[-6,-1],[6,0]].forEach(([x,y])=>{ell(c,x,y,1.2,1.2);c.fill();});
  } else if(ch.top==='idol'){
    c.beginPath();for(let i=0;i<=6;i++){const x=-7+i*2.33;c.lineTo(x,i%2?-19:-22.5);}c.strokeStyle='#FFFFFF';c.lineWidth=2.4;c.stroke();
    c.beginPath();c.moveTo(0,-16);c.lineTo(-6,-19.5);c.lineTo(-6,-12.5);c.closePath();fs(c,'#FFFFFF');
    c.beginPath();c.moveTo(0,-16);c.lineTo(6,-19.5);c.lineTo(6,-12.5);c.closePath();fs(c,'#FFFFFF');ell(c,0,-16,1.8,1.8);fs(c,'#FFD25A');
    [-9,-5].forEach(y=>{ell(c,0,y,1.1,1.1);fs(c,'#FFD25A');});
  } else if(ch.top==='robe'){
    c.beginPath();c.moveTo(-11,-22);c.quadraticCurveTo(0,-12,11,-22);c.lineTo(9,-24);c.lineTo(-9,-24);c.closePath();fs(c,shade(ch.topC,-0.3));
    ln(c,[[-9,-21.5],[0,-14.5],[9,-21.5]],'#E8C25A',1.3);ln(c,[[0,-14.5],[0,0]],'#E8C25A',1.3);ln(c,[[-9.8,-1],[9.8,-1]],'#E8C25A',1.3);
    c.fillStyle='#FFE27A';star(c,-5,-8,2.4);c.fill();star(c,5.5,-5,1.6);c.fill();
  }
  if(skirtish(ch)){
    c.beginPath();c.moveTo(-10,-1.5);c.lineTo(10,-1.5);c.lineTo(13.5,8);c.lineTo(-13.5,8);c.closePath();fs(c,ch.bottomC);
    const pl=shade(ch.bottomC,-0.3);
    if(ch.top==='idol'){c.beginPath();for(let i=0;i<=10;i++){const x=-13.5+i*2.7;c.lineTo(x,i%2?6:9);}c.strokeStyle='#FFFFFF';c.lineWidth=2.2;c.stroke();}
    if(ch.bottom==='plaid'){ln(c,[[-12,3.2],[12,3.2]],pl,1.2);[-6,0,6].forEach(x=>ln(c,[[x*0.95,-1],[x*1.25,7.5]],pl,1.1));}
    else{[-6,0,6].forEach(x=>ln(c,[[x*0.95,-1],[x*1.25,7.5]],pl,1.1));}
  }
}
function rope(c,pts,hc){ // one dreadlock: thick outlined cord with segment marks
  const path=()=>{c.beginPath();c.moveTo(pts[0][0],pts[0][1]);for(let i=1;i<pts.length-1;i++){const mx=(pts[i][0]+pts[i+1][0])/2,my=(pts[i][1]+pts[i+1][1])/2;c.quadraticCurveTo(pts[i][0],pts[i][1],mx,my);}const L=pts[pts.length-1];c.lineTo(L[0],L[1]);};
  c.lineCap='round';c.lineJoin='round';path();c.strokeStyle=OL;c.lineWidth=5.6;c.stroke();path();c.strokeStyle=hc;c.lineWidth=2.6;c.stroke();
  c.strokeStyle=shade(hc,-0.3);c.lineWidth=0.8;for(let i=1;i<pts.length;i++){const [x,y]=pts[i];ln(c,[[x-1.1,y-0.6],[x+1.1,y+0.6]],shade(hc,-0.3),0.8);}
}
function drawHairBack(c,ch){ // origin neck, behind the body
  if(BOY[ch.style]){if(BOY[ch.style].back)BOY[ch.style].back(c,ch);return;}
  if(ch.style==='dread'){ // many long locks hanging behind the shoulders
    [[-24,-30,-27,-8],[-20,-38,-23,-6],[-14,-44,-15,-5],[15,-44,16,-5],[21,-38,24,-6],[25,-30,28,-8]].forEach(([x0,y0,x1,y1])=>{
      const w=x1>0?1:-1;rope(c,[[x0,y0],[x0+w*3,y0+12],[x1-w*1,(y0+y1)/2+6],[x1+w*1.5,y1-6],[x1,y1]],ch.hair);});
  }
  if(ch.style==='long'){ // wavy long hair to the waist (double buns are drawn with the head)
    c.save();c.scale(0.84,1); // narrower back
    c.beginPath();c.moveTo(0,-47);
    c.bezierCurveTo(-22,-48,-30,-36,-29,-24);
    c.bezierCurveTo(-33,-16,-26,-10,-30,-2);
    c.bezierCurveTo(-34,6,-26,11,-29,20);
    c.quadraticCurveTo(-29.5,28,-22,26); // outer tips curl inward
    [[-22,19],[-18,26],[-13,19],[-8,25],[-3,19],[3,19],[8,25],[13,19],[18,26],[22,19]].forEach(p=>c.lineTo(p[0],p[1]));
    c.lineTo(22,26);c.quadraticCurveTo(29.5,28,29,20);
    c.bezierCurveTo(26,11,34,6,30,-2);c.bezierCurveTo(26,-10,33,-16,29,-24);
    c.bezierCurveTo(30,-36,22,-48,0,-47);c.closePath();fs(c,ch.hair);
    const d=shade(ch.hair,-0.2);
    [[-26,-14,-23,-4,-26,6,-23,18],[-21,-8,-18,2,-21,10,-18,20],[26,-14,23,-4,26,6,23,18],[21,-8,18,2,21,10,18,20]].forEach(([a,b,c1,d1,e,f,g,h])=>{
      c.beginPath();c.moveTo(a,b);c.bezierCurveTo(c1,d1,e,f,g,h);c.strokeStyle=d;c.lineWidth=1.1;c.stroke();});
    c.restore();
  }
  if(ch.style==='wing'){ // long hair: wide wings at cheek level, wide straight fall to the hips
    c.save();c.scale(0.88,1); // a little narrower
    c.beginPath();c.moveTo(0,-47);
    c.bezierCurveTo(-22,-48,-31,-36,-31,-26);
    // wing flaring out at cheek level, with two flicked tips
    c.lineTo(-37,-20);c.lineTo(-32,-18);c.lineTo(-38,-11);c.lineTo(-31,-9);
    // straight wide fall down to the hips, wavy edge
    c.bezierCurveTo(-34,0,-29,8,-33,17);c.lineTo(-30,26);
    [[-25,19],[-21,28],[-15,20],[-9,27],[-4,19],[0,23],[4,19],[9,27],[15,20],[21,28],[25,19]].forEach(p=>c.lineTo(p[0],p[1]));
    c.lineTo(30,26);c.lineTo(33,17);c.bezierCurveTo(29,8,34,0,31,-9);
    c.lineTo(38,-11);c.lineTo(32,-18);c.lineTo(37,-20);c.lineTo(31,-26);
    c.bezierCurveTo(31,-36,22,-48,0,-47);c.closePath();fs(c,ch.hair);
    const d=shade(ch.hair,-0.2);
    [[-29,-6,-28,8,-27,22],[-24,-4,-23,10,-21,23],[-19,2,-18,12,-16,22],[29,-6,28,8,27,22],[24,-4,23,10,21,23],[19,2,18,12,16,22],[-33,-19,-30,-16,-27,-15],[33,-19,30,-16,27,-15]]
      .forEach(([x0,y0,x1,y1,x2,y2])=>{c.beginPath();c.moveTo(x0,y0);c.quadraticCurveTo(x1,y1,x2,y2);c.strokeStyle=d;c.lineWidth=1.1;c.stroke();});
    c.restore();
  }
  if(ch.style==='twin'){ // high twin tails tied at the back, wavy, to the shoulders
    [1,-1].forEach(m=>{c.save();c.scale(m,1);
      c.beginPath();c.moveTo(14,-42);
      c.bezierCurveTo(34,-48,37,-31,31,-21);
      c.bezierCurveTo(26,-13,35,-7,29,3);
      c.bezierCurveTo(23,-3,20,-11,24,-19);
      c.bezierCurveTo(27,-26,24,-33,15,-34);c.closePath();fs(c,ch.hair);
      c.beginPath();c.moveTo(24,-40);c.quadraticCurveTo(32,-33,27,-22);c.strokeStyle=shade(ch.hair,-0.22);c.lineWidth=1.2;c.stroke();
      c.fillStyle=shade(ch.hair,0.35);ell(c,27,-40,3,1.5,0.6);c.fill();
      rr(c,18,-42,5,7,2);fs(c,'#2E2C3C'); // hair tie, mostly behind the head
      c.restore();});
  }
  if(ch.style==='pony'){ // high ponytail: tied at the top back, big tail arcs out and curls at the tip
    c.save();c.scale(-1,1); // tail on the left side
    c.beginPath();c.moveTo(6,-46);
    c.bezierCurveTo(26,-64,46,-40,38,-14);
    c.bezierCurveTo(35,-6,27,-3,31,5);
    c.bezierCurveTo(22,2,24,-8,27,-15);
    c.bezierCurveTo(31,-26,26,-36,14,-36);c.closePath();fs(c,ch.hair);
    const d=shade(ch.hair,-0.22);
    [[[20,-50],[36,-46],[35,-22]],[[26,-44],[33,-34],[30,-18]]].forEach(([p,k,q])=>{c.beginPath();c.moveTo(p[0],p[1]);c.quadraticCurveTo(k[0],k[1],q[0],q[1]);c.strokeStyle=d;c.lineWidth=1.2;c.stroke();});
    c.fillStyle=shade(ch.hair,0.35);ell(c,31,-42,4,2,0.9);c.fill();
    c.restore();
  }
  if(ch.style==='hime'){ // very long straight hair, blunt ends, a little wider at the bottom
    c.beginPath();c.moveTo(0,-47);c.bezierCurveTo(-22,-48,-28,-36,-27,-22);
    c.quadraticCurveTo(-29,0,-29,17);
    [[-26,14],[-24,19],[-20,15],[-17,20],[-13,15],[0,17],[13,15],[17,20],[20,15],[24,19],[26,14],[29,17]].forEach(p=>c.lineTo(p[0],p[1]));
    c.quadraticCurveTo(29,0,27,-22);c.bezierCurveTo(28,-36,22,-48,0,-47);c.closePath();fs(c,ch.hair);
    const d=shade(ch.hair,-0.22);
    [[-25,-8,-26,15],[-20,0,-21,16],[25,-8,26,15],[20,0,21,16]].forEach(([x0,y0,x1,y1])=>ln(c,[[x0,y0],[x1,y1]],d,1.1));
  }
  if(ch.style==='braid'){[-1,1].forEach(sd=>{for(let k=3;k>=0;k--){ell(c,sd*21,-8+k*6,4.6,4,sd*0.3);fs(c,ch.hair);}ell(c,sd*21,15,2.6,2.6);fs(c,'#E5534B');ln(c,[[sd*20,18],[sd*21.5,23]],OL,2.2);ln(c,[[sd*20,18],[sd*21.5,23]],ch.hair,1);});}
  if(ch.style==='side'){ // big curly side tail, tied high on the left
    c.save();c.scale(-1,1);
    c.beginPath();c.moveTo(16,-44);
    c.bezierCurveTo(32,-52,44,-40,38,-28);
    c.bezierCurveTo(46,-22,44,-10,37,-8);
    c.bezierCurveTo(44,-2,40,10,31,10);
    c.bezierCurveTo(27,11,25,6,29,4);
    c.bezierCurveTo(32,2,29,-4,26,-8);
    c.bezierCurveTo(30,-14,30,-22,26,-28);
    c.bezierCurveTo(28,-34,24,-38,16,-36);c.closePath();fs(c,ch.hair);
    const d=shade(ch.hair,-0.22);
    [[[30,-44],[40,-38],[34,-28]],[[38,-24],[42,-16],[35,-10]],[[36,-4],[38,4],[31,7]]].forEach(([p,k,q])=>{c.beginPath();c.moveTo(p[0],p[1]);c.quadraticCurveTo(k[0],k[1],q[0],q[1]);c.strokeStyle=d;c.lineWidth=1.2;c.stroke();});
    c.fillStyle=shade(ch.hair,0.35);ell(c,33,-44,3.5,1.6,0.5);c.fill();
    c.restore();
  }
}
function bangs(c,ch){
  // fringe = curved locks (tip / gap alternating), sw: which way the locks lean (0 = straight cut, 'out' = away from the parting)
  const B={
    bob:   {sw:-1,  p:[[24.5,-9],[19.5,-14],[15,-24],[10.5,-15],[5.5,-25],[1,-14.5],[-3.5,-25],[-8,-15.5],[-12.5,-24],[-17,-14],[-23.5,-9]]},
    twin:  {sw:1,   p:[[24,-11],[19,-15],[14,-24],[9.5,-16],[4.5,-25.5],[0,-15.5],[-5,-25],[-9.5,-16],[-14.5,-24],[-18.5,-14.5],[-23.5,-11]]},
    braid: {sw:-1,  p:[[24,-11],[19,-15],[14,-24],[9.5,-16],[4.5,-25.5],[0,-15.5],[-5,-25],[-9.5,-16],[-14.5,-24],[-18.5,-14.5],[-23.5,-11]]},
    long:  {sw:'out',p:[[24.5,-8],[21,-12],[18,-24],[15,-14],[12,-25],[8.5,-15],[5,-26],[2,-17],[0.5,-24],[-1,-17],[-4,-26],[-7.5,-15],[-11,-25],[-14,-14],[-17,-24],[-20,-12],[-23.5,-8]]},
    wing:  {sw:'out',p:[[24.5,-8],[21,-12],[18,-24],[15,-14],[12,-25],[8.5,-15],[5,-26],[2,-17],[0.5,-24],[-1,-17],[-4,-26],[-7.5,-15],[-11,-25],[-14,-14],[-17,-24],[-20,-12],[-23.5,-8]]},
    pony:  {sw:-1,  p:[[24,-12],[20,-16.5],[15,-25],[9,-16.5],[3,-26],[-3.5,-16],[-9,-25],[-15,-14],[-23.5,-8]]},
    bun:   {sw:1,   p:[[24,-11],[18.5,-15],[13,-25],[7,-16],[1,-26],[-5,-16],[-11,-25],[-17,-15],[-23.5,-11]]},
    side:  {sw:-1,  p:[[24,-12],[19,-16],[13,-26],[6,-15],[0,-26],[-6,-16],[-12,-25],[-18,-13],[-23.5,-8]]},
    center:{sw:'out',p:[[22.8,-16],[21.5,-19],[18.5,-13.5],[16,-20.5],[12.5,-16.5],[9.5,-22],[4.5,-18.5],[6,-25.5],[0.6,-32.5],[0,-32.5],[-5.5,-25.5],[-4,-18.5],[-9,-22],[-11.5,-16.5],[-15,-20.5],[-17.5,-13.5],[-20.5,-19],[-21.8,-16]]}, // curtains from a centre parting, inner tips curl inward
    short: {sw:-1,  p:[[24.5,-11],[20.5,-15],[15.5,-23.5],[11,-17],[5.5,-25],[0.5,-17.5],[-5,-25],[-10,-17],[-15,-23.5],[-19.5,-14.5],[-24,-11]]},
    spiky: {sw:1,   p:[[24,-14],[22,-21],[17,-19],[14,-27],[9,-20],[5,-29],[0,-20],[-5,-28],[-9,-20],[-15,-27],[-18,-18],[-24,-14]]},
    hime:  {sw:0,   p:[[23,-21],[18,-21],[17,-23.5],[11,-21],[6,-21],[1,-21],[-4,-21],[-9,-21],[-14,-21],[-17,-23.5],[-18,-21],[-23,-21]]},
    bozu:  {sw:0,   p:[[23,-16],[20.5,-17],[19.5,-25],[17.00,-27.29],[12.88,-29.35],[8.75,-30.82],[4.62,-31.71],[0.50,-32.00],[-3.62,-31.71],[-7.75,-30.82],[-11.88,-29.35],[-16.00,-27.29],[-18.5,-25],[-19.5,-17],[-22,-16]]}, // buzz cut: smooth hairline, no fringe
    dread: {sw:'out',p:[[24.5,-12],[20.5,-14],[17,-23],[13,-18],[9,-27],[5,-21],[0.5,-30],[0,-30],[-4,-21],[-8,-27],[-12,-18],[-16,-23],[-19.5,-14],[-23.5,-12]]},
    mash:  {sw:1,   p:[[26,-11.5],[24,-15.7],[23,-11.3],[21,-17.5],[19,-14.7],[17,-19.9],[14,-16.5],[11,-21.0],[8,-17.5],[5,-21.5],[2,-18.0],[-1,-21.5],[-4,-18.0],[-7,-21.5],[-10,-17.5],[-13,-21.0],[-16,-16.5],[-19,-20.7],[-21,-15.5],[-22.5,-18.1],[-24,-11.7],[-25.5,-15.3],[-26,-10.5]]}
  }[ch.style==='mohawk'?'bozu':ch.style];
  const R=ch.style==='mash'?27:(ch.style==='bozu'||ch.style==='mohawk')?22.6:24;
  c.save();if(ch.style==='mash'){c.translate(0.5,0);c.scale(0.886,1);c.translate(-0.5,0);} // narrower mash fringe
  c.beginPath();if(ch.style==='mash')c.ellipse(0.5,-22.5,R,24,0,Math.PI,Math.PI*2);else c.arc(0.5,-22,R,Math.PI,Math.PI*2);
  let prev=[0.5+R,-22];
  B.p.forEach(pt=>{
    if(B.sw===0){c.lineTo(pt[0],pt[1]);}
    else{const sw=B.sw==='out'?(pt[0]+prev[0]>1?1:-1):B.sw;
      c.quadraticCurveTo((prev[0]+pt[0])/2+sw*2.6,(prev[1]+pt[1])/2+0.8,pt[0],pt[1]);}
    prev=pt;});
  c.closePath();fs(c,ch.style==='mohawk'?shaved(ch):ch.hair);c.restore();
  if(ch.style==='center'){const d2=shade(ch.hair,-0.22);[[[0.3,-45],[0.5,-40],[0.3,-34]],[[-1.5,-36],[-9,-31],[-13,-20]],[[2,-36],[10,-31],[14,-20]]].forEach(([a,k,b])=>{c.beginPath();c.moveTo(a[0],a[1]);c.quadraticCurveTo(k[0],k[1],b[0],b[1]);c.strokeStyle=d2;c.lineWidth=1.1;c.lineCap='round';c.stroke();});}
  // strand lines on the crown
  const d=shade(ch.hair,-0.18);
  if(ch.style==='mohawk'){c.fillStyle=shade(shaved(ch),-0.12);[[-12,-38],[-6,-42],[2,-43],[9,-41],[15,-37],[-16,-31],[-9,-35],[-2,-38],[6,-37],[13,-33],[19,-29],[-20,-27]].forEach(([x,y])=>{ell(c,x,y,0.7,0.7);c.fill();});return;} // short stubble texture
  [[[-8,-43],[-14,-38],[-16,-30]],[[13,-41],[18,-37],[19,-30]]].forEach(([a,k,b])=>{
    c.beginPath();c.moveTo(a[0],a[1]);c.quadraticCurveTo(k[0],k[1],b[0],b[1]);c.strokeStyle=d;c.lineWidth=1.1;c.lineCap='round';c.stroke();});
}
function sideLocks(c,ch){ // locks in front of the ears, framing the face
  if(ch.style==='short'){[1,-1].forEach(m=>{const X=x=>m>0?x:0.5-x;
    c.beginPath();c.moveTo(X(-24.5),-21);c.quadraticCurveTo(X(-26.5),-10,X(-21),-5.5);c.quadraticCurveTo(X(-17.5),-4.5,X(-17),-7.5);c.quadraticCurveTo(X(-19.5),-8,X(-19.5),-11);c.quadraticCurveTo(X(-19.5),-16,X(-16),-19);c.closePath();fs(c,ch.hair);});return;}
  if(!['bob','pony','twin','long','wing','bun','braid','side'].includes(ch.style))return;
  const len=ch.style==='bob'?0:3;
  if(ch.style==='long'||ch.style==='wing'){[1,-1].forEach(m=>{const X=x=>m>0?x:0.5-x;
    c.beginPath();c.moveTo(X(-24),-22);c.bezierCurveTo(X(-28),-14,X(-27.5),-3,X(-21.5),0);c.quadraticCurveTo(X(-17),1.5,X(-15.5),-2);c.quadraticCurveTo(X(-18),-1,X(-20),-4);c.quadraticCurveTo(X(-21.5),-11,X(-16),-19);c.closePath();fs(c,ch.hair); // tip curls inward
    c.beginPath();c.moveTo(X(-22),-15);c.quadraticCurveTo(X(-23),-9,X(-21.5),-4);c.strokeStyle=shade(ch.hair,-0.2);c.lineWidth=1;c.stroke();});return;}
  [1,-1].forEach(m=>{const X=x=>m>0?x:0.5-x;
    c.beginPath();c.moveTo(X(-24),-21);c.quadraticCurveTo(X(-25.5),-9+len,X(-19.5),-1+len);c.quadraticCurveTo(X(-20.5),-11,X(-16),-19);c.closePath();fs(c,ch.hair);});
}

/* ---------- 男の子向けの髪型（2026-12 追加）: base = 頭の後ろの髪, front = 顔の前の髪, back = 体のうしろ ---------- */
function curve(c,pts){ // smooth closed-ish path through points (quadratic midpoints)
  c.moveTo(pts[0][0],pts[0][1]);for(let i=1;i<pts.length-1;i++){const mx=(pts[i][0]+pts[i+1][0])/2,my=(pts[i][1]+pts[i+1][1])/2;c.quadraticCurveTo(pts[i][0],pts[i][1],mx,my);}const L=pts[pts.length-1];c.lineTo(L[0],L[1]);}
function strands(c,ch,list,k){const d=shade(ch.hair,k||-0.2);list.forEach(([a,q,b])=>{c.beginPath();c.moveTo(a[0],a[1]);c.quadraticCurveTo(q[0],q[1],b[0],b[1]);c.strokeStyle=d;c.lineWidth=1.1;c.lineCap='round';c.stroke();});}
function locks(c,pts,sw){ // fringe edge, right → left, tips and gaps alternating (same feel as bangs())
  let prev=pts[0];c.lineTo(prev[0],prev[1]);
  pts.slice(1).forEach(pt=>{const w=sw==='out'?(pt[0]+prev[0]>1?1:-1):sw;c.quadraticCurveTo((prev[0]+pt[0])/2+w*2.6,(prev[1]+pt[1])/2+0.8,pt[0],pt[1]);prev=pt;});}
function burns(c,ch,y,col){ // short sideburns in front of the ears (y = lower end)
  [1,-1].forEach(m=>{const X=x=>m>0?x:0.5-x;c.beginPath();c.moveTo(X(-24.2),-21);c.quadraticCurveTo(X(-24.8),y+4,X(-21.5),y);c.quadraticCurveTo(X(-19.5),y-1,X(-19),y-4);c.quadraticCurveTo(X(-19.5),-15,X(-16.5),-20);c.closePath();fs(c,col||ch.hair);});}
const BOY={
  upbang:{name:'アップバング', // 前髪を上げておでこを出す。いちばん人気の短髪
    base(c,ch){ell(c,0.3,-23.5,25,23.8);fs(c,ch.hair);},
    front(c,ch){burns(c,ch,-9);
      // 頭の線（左→右）。前から見て右上で前髪が立ち上がって、ふわっと右へ流れる
      c.beginPath();c.moveTo(-24.5,-21);c.ellipse(0.3,-23.5,25,23.8,0,Math.PI*1.03,Math.PI*1.42);
      curve(c,[[-8,-45],[-8,-50.5],[2,-53.5],[12.5,-52],[18.5,-46],[20.5,-42.5],[19,-41]]);
      c.ellipse(0.3,-23.5,25,23.8,0,Math.PI*1.8,Math.PI*1.97);
      locks(c,[[24.5,-21],[22,-19],[19,-27],[14.5,-26],[10,-32],[4.5,-29.5],[-1,-33.5],[-6,-29.5],[-11,-31.5],[-15.5,-26],[-19.5,-27],[-22,-19],[-24.5,-21]],'out');
      c.closePath();fs(c,ch.hair);
      strands(c,ch,[[[-6,-32],[-7,-42],[2,-48.5]],[[4,-32],[6,-40],[13.5,-46]],[[-14,-29],[-15,-37],[-10,-43]]]);}},
  twoblock:{name:'ツーブロック', // 耳まわりを短く刈り、上は長め
    base(c,ch){ell(c,0.5,-22,25,23.4);fs(c,mixc(ch.skin,ch.hair,0.55));},
    front(c,ch){
      c.fillStyle=shade(mixc(ch.skin,ch.hair,0.55),-0.18);[[-22.5,-22],[-23,-17],[-22,-12],[23,-22],[24,-17],[23.5,-12]].forEach(([x,y])=>{ell(c,x,y,0.7,0.7);c.fill();});
      c.beginPath();c.moveTo(-26.5,-27);c.ellipse(0.3,-25.5,26.8,24.5,0,Math.PI*1.03,Math.PI*1.97);
      locks(c,[[26.5,-27],[23.5,-25],[20,-17],[16,-23.5],[11,-16],[6,-23],[1,-16.5],[-4,-22.5],[-9,-16],[-14,-23],[-18.5,-17.5],[-22,-25],[-26.5,-27]],1);
      c.closePath();fs(c,ch.hair);
      strands(c,ch,[[[-6,-46],[-14,-40],[-17,-30]],[[6,-46],[15,-41],[19,-32]],[[0,-47],[2,-38],[3,-28]]]);}},
  wolf:{name:'ウルフ', // えり足が外にはねる、少し長めのくせ毛
    back(c,ch){[1,-1].forEach(m=>{c.save();c.scale(m,1);
      c.beginPath();curve(c,[[8,-24],[20,-20],[22,-10],[28,-5],[22,-4],[20,0],[15,-5],[8,-8]]);c.closePath();fs(c,ch.hair);c.restore();});},
    base(c,ch){c.beginPath();c.moveTo(-26,-20);c.ellipse(0,-23.5,26,24.5,0,Math.PI*0.96,Math.PI*2.04);c.lineTo(25,-12);c.lineTo(-25,-12);c.closePath();fs(c,ch.hair);},
    front(c,ch){
      [1,-1].forEach(m=>{const X=x=>m>0?x:0.5-x;c.beginPath();c.moveTo(X(-24.5),-22);c.quadraticCurveTo(X(-27),-10,X(-25),-3);c.lineTo(X(-22.5),-6);c.lineTo(X(-21),-1);c.quadraticCurveTo(X(-19.5),-9,X(-18.5),-12);c.quadraticCurveTo(X(-19.5),-16,X(-16),-20);c.closePath();fs(c,ch.hair);});
      c.beginPath();c.moveTo(-24.5,-20);c.ellipse(0,-23.5,25,24,0,Math.PI*1.02,Math.PI*1.98);
      locks(c,[[24.5,-20],[21,-15],[17.5,-24],[13.5,-14],[9,-25],[4.5,-15],[0,-26],[-4.5,-16],[-9,-25],[-13.5,-14],[-17.5,-23],[-21,-15],[-24.5,-20]],'out');
      c.closePath();fs(c,ch.hair);
      c.beginPath();c.moveTo(0,-47);c.quadraticCurveTo(-2,-54,4,-55);c.strokeStyle=OL;c.lineWidth=LW+2;c.lineCap='round';c.stroke();c.strokeStyle=ch.hair;c.lineWidth=2;c.stroke();
      strands(c,ch,[[[-8,-43],[-14,-38],[-16,-30]],[[13,-41],[18,-37],[19,-30]]]);}},
  shichisan:{name:'七三分け', // まじめな分け目。前髪をななめに流す
    base(c,ch){ell(c,0.3,-23.3,25,23.8);fs(c,ch.hair);},
    front(c,ch){burns(c,ch,-8);
      c.beginPath();c.moveTo(-24.5,-21);c.ellipse(0.3,-23.3,25,23.8,0,Math.PI*1.03,Math.PI*1.97);
      c.lineTo(24.5,-21);c.quadraticCurveTo(24,-14,21.5,-13);c.quadraticCurveTo(21,-17,19,-19);c.quadraticCurveTo(17,-15,15,-16);
      c.bezierCurveTo(10,-20,0,-26,-9,-33);c.quadraticCurveTo(-13,-28,-15,-22);c.quadraticCurveTo(-17,-25,-19,-23);c.quadraticCurveTo(-22,-20,-24.5,-21);
      c.closePath();fs(c,ch.hair);
      c.beginPath();c.moveTo(-9,-33);c.quadraticCurveTo(-8,-40,-6,-46);c.strokeStyle=shade(ch.hair,-0.3);c.lineWidth=1.3;c.stroke();
      strands(c,ch,[[[-5,-40],[6,-36],[16,-23]],[[-3,-46],[12,-42],[21,-28]],[[-12,-38],[-17,-33],[-19,-26]]]);}},
  sport:{name:'スポーツ刈り', // 部活っぽい短い髪。生えぎわがまっすぐ
    base(c,ch){c.beginPath();const n=26;for(let i=0;i<=n;i++){const a=Math.PI*0.97+i/n*Math.PI*1.06,r=i%2?24.4:23.2;c.lineTo(0.5+Math.cos(a)*r,-23+Math.sin(a)*r);}c.lineTo(22,-14);c.lineTo(-21,-14);c.closePath();fs(c,ch.hair);},
    front(c,ch){burns(c,ch,-12);
      c.beginPath();c.moveTo(-23.2,-23);c.arc(0.5,-23,23.7,Math.PI,Math.PI*2);c.lineTo(24,-22);c.quadraticCurveTo(20,-23,19,-28);
      for(let i=0;i<=10;i++){const x=19-i*3.8;c.lineTo(x,(i%2?-29.5:-31)-Math.sin(i/10*Math.PI)*1.5);}
      c.quadraticCurveTo(-20,-23,-23.2,-23);c.closePath();fs(c,ch.hair);
      c.fillStyle=shade(ch.hair,-0.25);[[-12,-38],[-5,-42],[3,-43],[10,-41],[16,-36],[-17,-32],[-9,-35],[0,-37],[8,-36],[14,-31]].forEach(([x,y])=>{ell(c,x,y,0.8,0.8);c.fill();});}},
  perm:{name:'ふわパーマ', // くるくるのくせ毛。まるいシルエット
    back(c,ch){[1,-1].forEach(m=>{[[22,-12,4],[19,-6,3.6]].forEach(([x,y,r])=>{ell(c,m*x+0.5,y,r,r);fs(c,ch.hair);});});},
    base(c,ch){c.beginPath();const n=15;for(let i=0;i<=n;i++){const a=Math.PI*0.95+i/n*Math.PI*1.1,x=0.5+Math.cos(a)*23.5,y=-23+Math.sin(a)*23;c.arc(x,y,4.6,a-1.7,a+1.7);}c.closePath();fs(c,ch.hair);},
    front(c,ch){
      [1,-1].forEach(m=>{[[22.5,-18],[21.5,-11]].forEach(([x,y])=>{ell(c,m*x+0.5,y,3.6,3.6);fs(c,ch.hair);c.beginPath();c.arc(m*x+0.5,y,1.6,0.5,4.2);c.strokeStyle=shade(ch.hair,-0.25);c.lineWidth=1;c.stroke();});});
      c.beginPath();c.moveTo(-24,-21);c.arc(0.5,-22.5,24.5,Math.PI*1.03,Math.PI*1.97);
      const tips=[[22,-20],[17,-22],[11.5,-24],[5.5,-25.5],[-0.5,-25],[-6.5,-25],[-12.5,-23.5],[-18,-21.5],[-23,-19]];
      c.lineTo(24.5,-23);tips.forEach(([x,y],i)=>{const r=3.2;c.arc(x,y,r,-0.2,Math.PI+0.2,false);});
      c.closePath();fs(c,ch.hair);
      const d=shade(ch.hair,-0.25);[[-12,-38],[-2,-42],[9,-40],[17,-33],[-18,-31],[3,-33],[-8,-31],[13,-29]].forEach(([x,y])=>{c.beginPath();c.arc(x,y,2.4,0.3,4.4);c.strokeStyle=d;c.lineWidth=1.1;c.stroke();});}}
};
function drawHead(c,ch,blink){ // origin neck, up negative
  rr(c,-3.2,-5,6.4,6.5,1.5);fs(c,shade(ch.skin,-0.06));
  if(ch.style==='bob'){
    c.beginPath();c.moveTo(-25.5,-22);c.ellipse(0,-23,25.5,24,0,Math.PI,Math.PI*2);c.lineTo(25.5,-5);c.quadraticCurveTo(23,0,17,-1);c.lineTo(-17,-1);c.quadraticCurveTo(-23,0,-25.5,-5);c.closePath();fs(c,ch.hair);
  } else if(ch.style==='spiky'){
    c.beginPath();const n=14;for(let i=0;i<=n;i++){const a=Math.PI*0.92+i/n*Math.PI*1.16,r=i%2?28.5:25;c.lineTo(Math.cos(a)*r,-23+Math.sin(a)*r);}
    c.lineTo(22,-8);c.lineTo(-22,-8);c.closePath();fs(c,ch.hair);
  } else if(ch.style==='short'){ell(c,0,-23.3,25.5,23.6);fs(c,ch.hair);}
  else if(ch.style==='bozu'){ell(c,0.5,-23,23.6,23.2);fs(c,ch.skin);} // bald head
  else if(ch.style==='mohawk'){c.beginPath();c.moveTo(-22.3,-17);c.ellipse(0.5,-22.8,23,22.5,0,Math.PI*0.96,Math.PI*2.04);c.quadraticCurveTo(23,-13,20,-13);c.lineTo(-19,-13);c.quadraticCurveTo(-22,-13,-22.3,-17);c.closePath();fs(c,shaved(ch));} // shaved sides
  else if(ch.style==='center'){c.beginPath();c.moveTo(-24.2,-19);c.ellipse(0,-23.3,24.5,23.3,0,Math.PI*1.06,Math.PI*1.94);c.quadraticCurveTo(23,-12,19,-11);c.lineTo(-19,-11);c.quadraticCurveTo(-23,-12,-24.2,-19);c.closePath();fs(c,ch.hair);} // short at the sides: nothing sticks out beside the cheeks
  else if(ch.style==='mash'){ell(c,0.5,-23,24.3,23.6);fs(c,ch.hair);}
  else if(ch.style==='long'){[1,-1].forEach(m=>{ell(c,m*19.5,-43,9,8.5);fs(c,ch.hair);c.beginPath();c.arc(m*19.5,-43,4.5,0.3,4.5);c.strokeStyle=shade(ch.hair,-0.2);c.lineWidth=1.1;c.stroke();});ell(c,0,-23,25,24.5);fs(c,ch.hair);}
  else if(ch.style==='bun'){ // two small buns on top + short bob to the jaw
    [1,-1].forEach(m=>{ell(c,m*17.5,-45,7.5,7);fs(c,ch.hair);c.beginPath();c.arc(m*17.5,-45,3.6,0.4,4.6);c.strokeStyle=shade(ch.hair,-0.2);c.lineWidth=1.1;c.stroke();});
    c.beginPath();c.moveTo(-25.5,-22);c.arc(0,-23,25.5,Math.PI,Math.PI*2);c.lineTo(25.5,-7);c.quadraticCurveTo(24,-1,18,-2);c.lineTo(-18,-2);c.quadraticCurveTo(-24,-1,-25.5,-7);c.closePath();fs(c,ch.hair);}
  else if(BOY[ch.style])BOY[ch.style].base(c,ch);
  else {ell(c,0,-23,25,24.5);fs(c,ch.hair);}

  if(ch.style==='side'){ // small dark bow at the tie
    c.save();c.translate(-19.5,-40);c.rotate(-0.7);
    c.beginPath();c.moveTo(0,0);c.lineTo(-7,-5);c.lineTo(-6,3.5);c.closePath();fs(c,'#2E2C3C');
    c.beginPath();c.moveTo(0,0);c.lineTo(7,-5);c.lineTo(6,3.5);c.closePath();fs(c,'#2E2C3C');
    ell(c,0,0,2.6,2.4);fs(c,'#2E2C3C');c.restore();}
  ell(c,1.5,-18.5,21,18.5);if(ch.style==='bozu'){c.fillStyle=ch.skin;c.fill();}else fs(c,ch.skin);
  if(ch.style==='hime'){ // side locks cut straight at the jaw + small ahoge
    [1,-1].forEach(m=>{const X=x=>m>0?x:0.5-x;c.beginPath();c.moveTo(X(-24.5),-22);c.quadraticCurveTo(X(-25.5),-10,X(-24.5),-1);c.lineTo(X(-22.5),-4);c.lineTo(X(-20.5),0);c.lineTo(X(-18.5),-3.5);c.lineTo(X(-16.5),-0.5);c.quadraticCurveTo(X(-17),-11,X(-16),-21);c.closePath();fs(c,ch.hair);
      ln(c,[[X(-20.5),-18],[X(-20.5),-4]],shade(ch.hair,-0.22),1);});
    c.beginPath();c.moveTo(0,-46);c.quadraticCurveTo(-2,-55,5,-56);c.strokeStyle=OL;c.lineWidth=LW+2;c.stroke();c.strokeStyle=ch.hair;c.lineWidth=2;c.stroke();}
  if(BOY[ch.style])BOY[ch.style].front(c,ch);
  else{sideLocks(c,ch);
  if(ch.style!=='bozu')bangs(c,ch);}
  if(ch.style==='dread'){ // locks framing the face and a small bundle tied on top
    [1,-1].forEach(m=>{const X=x=>m>0?x+1.5:1.5-x;rope(c,[[X(-19),-26],[X(-23),-18],[X(-22.5),-11]],ch.hair);rope(c,[[X(-14),-24],[X(-18),-14],[X(-17.5),-7]],ch.hair);});
    [[3,-46,-4,-58],[5,-46,4,-61],[7,-46,12,-58],[8,-45,15,-52]].forEach(([a,b,x,y])=>rope(c,[[a,b],[(a+x)/2+1,(b+y)/2-1],[x,y]],ch.hair));
    rr(c,1.5,-48.5,8,4,2);fs(c,'#3E8F6E');}
  if(ch.style==='dread'){ // woven rows (braids) running from the hairline to the crown
    c.save();ell(c,0,-23,24,23.5);c.clip();
    [-18,-11,-4,3,10,17].forEach(x0=>{const pts=[];for(let k=0;k<=5;k++){const t=k/5;pts.push([x0*(1-0.55*t)+(x0>0?1:-1)*Math.sin(t*3)*1.2+1,-24-t*22]);}
      const hc=ch.hair;c.lineCap='round';c.beginPath();c.moveTo(pts[0][0],pts[0][1]);pts.slice(1).forEach(p=>c.lineTo(p[0],p[1]));c.strokeStyle=OL;c.lineWidth=5;c.stroke();c.strokeStyle=hc;c.lineWidth=3;c.stroke();
      for(let k=0;k<pts.length-1;k++){for(let h=0;h<2;h++){const t=(h+0.5)/2,px=pts[k][0]+(pts[k+1][0]-pts[k][0])*t,py=pts[k][1]+(pts[k+1][1]-pts[k][1])*t;ln(c,[[px-1.4,py+0.3],[px+0.2,py-1.4]],shade(hc,-0.35),0.8);}}});
    c.restore();}
  if(ch.style==='mohawk'){ // spiky crest along the centre of the head
    c.save();c.translate(1,-44);c.scale(0.8,0.75);c.translate(-1,38);
    c.beginPath();c.moveTo(-4.5,-38);c.lineTo(-9,-47);c.lineTo(-4,-46);c.lineTo(-7,-57);c.lineTo(-1,-51);c.lineTo(0.5,-63);c.lineTo(4,-51);c.lineTo(10,-58);c.lineTo(7.5,-46);c.lineTo(12.5,-48);c.lineTo(7,-38);c.quadraticCurveTo(1,-41,-4.5,-38);c.closePath();c.lineJoin='round';fs(c,ch.hair);
    ln(c,[[0.5,-56],[1,-44]],shade(ch.hair,-0.2),1);ln(c,[[-4,-49],[-2,-42]],shade(ch.hair,-0.2),1);c.restore();}
  if(ch.style==='wing'){ // side-up tufts with small black bows
    [1,-1].forEach(m=>{c.save();c.translate(m*19+0.5,-41);c.scale(m,1);
      c.beginPath();c.moveTo(-3,2);c.quadraticCurveTo(3,-8,9,-5);c.quadraticCurveTo(4,-2,3,4);c.closePath();fs(c,ch.hair);
      c.beginPath();c.moveTo(0,0);c.lineTo(-6,-4);c.lineTo(-5,3);c.closePath();fs(c,'#2E2C3C');
      c.beginPath();c.moveTo(0,0);c.lineTo(6,-4);c.lineTo(5,3);c.closePath();fs(c,'#2E2C3C');
      ell(c,0,0,2.2,2);fs(c,'#2E2C3C');c.restore();});}
  if(ch.style==='pony'){ // bow at the tie (left back), in front of the hair outline
    c.save();c.translate(-12,-44);c.rotate(-0.25);
    c.beginPath();c.moveTo(0,0);c.lineTo(-9,-7);c.lineTo(-8,4);c.closePath();fs(c,'#E5534B');
    c.beginPath();c.moveTo(0,0);c.lineTo(9,-7);c.lineTo(8,4);c.closePath();fs(c,'#E5534B');
    ell(c,0,0,4,3.6);fs(c,'#F07A70');c.restore();}
  if(ch.style==='bozu'){c.fillStyle='rgba(255,255,255,.45)';ell(c,-9,-38,4.5,2,-0.5);c.fill();c.fillStyle='rgba(0,0,0,0)';}else if(ch.style==='mohawk')c.fillStyle='rgba(0,0,0,0)';else c.fillStyle=shade(ch.hair,0.35);[[-10,-38,4,1.6,-0.4],[-3,-41,2.4,1.3,-0.1],[9,-39,3,1.4,0.3]].forEach(([x,y,rx,ry,r])=>{ell(c,x,y,rx,ry,r);c.fill();});

  if(ch.style==='short'){c.beginPath();c.moveTo(2,-46.5);c.bezierCurveTo(1.5,-52,7.5,-53.5,8,-50.5);c.quadraticCurveTo(8,-48.5,5.5,-49);c.strokeStyle=OL;c.lineWidth=LW+2.2;c.lineCap='round';c.stroke();c.strokeStyle=ch.hair;c.lineWidth=2.2;c.stroke();}
  if(ch.style==='spiky'){c.beginPath();c.moveTo(1,-47);c.quadraticCurveTo(4,-56,11,-55);c.strokeStyle=OL;c.lineWidth=LW+2.4;c.stroke();c.strokeStyle=ch.hair;c.lineWidth=2.4;c.stroke();}
  // eyes (simple, hand-drawn feel: solid dark, at most one small highlight)
  c.save();c.translate(-2,2); // keep face parts centred on the face
  if(ch.style==='bozu'){c.translate(3.5,-17);c.scale(1.15,1.15);c.translate(-3.5,11);} // bald head: spread the parts over the bigger face
  [[-3.5,-16],[10.5,-16]].forEach(([x,y],i)=>{
    const sh=ch.eyeShape, s=i?1:-1;
    if(blink||sh==='smile'){c.beginPath();
      if(sh==='smile'&&!blink){c.moveTo(x-3.2,y+1.2);c.quadraticCurveTo(x,y-3.2,x+3.2,y+1.2);}
      else{c.moveTo(x-3,y+0.6);c.lineTo(x+3,y+0.6);}
      c.strokeStyle=OL;c.lineWidth=2;c.lineCap='round';c.stroke();return;}
    if(sh==='itome'){c.beginPath();c.moveTo(x-4.2,y+0.8);c.quadraticCurveTo(x,y-2.2,x+4.2,y+0.8);c.strokeStyle=OL;c.lineWidth=1.5;c.lineCap='round';c.stroke();return;}
    if(sh==='a_kire'){ // 切れ長: narrow almond eye, calm flat upper lid, iris partly hidden
      const almond=()=>{c.beginPath();c.moveTo(x-4.4*s,y+1.2);c.bezierCurveTo(x-2.6*s,y-2.6,x+3*s,y-3.4,x+5.6*s,y-1);c.bezierCurveTo(x+4*s,y+3.6,x-2*s,y+4,x-4.4*s,y+1.2);c.closePath();};
      c.save();almond();c.fillStyle='#fff';c.fill();c.clip();
      const g=c.createLinearGradient(0,y-3.5,0,y+4.5);g.addColorStop(0,shade(ch.eye,-0.55));g.addColorStop(0.55,ch.eye);g.addColorStop(1,shade(ch.eye,0.5));
      ell(c,x+0.4*s,y+0.8,3.2,3.9);c.fillStyle=g;c.fill();
      ell(c,x+0.4*s,y+0.4,1.4,2);c.fillStyle=shade(ch.eye,-0.65);c.fill();
      c.fillStyle='#fff';ell(c,x-0.6,y-0.6,1.1,1.2);c.fill();c.restore();
      // upper lid: thick, nearly level, extends past the outer corner
      c.beginPath();c.moveTo(x-4.8*s,y+1);c.bezierCurveTo(x-2.6*s,y-3.4,x+3*s,y-4.4,x+6.6*s,y-1.4);c.lineTo(x+5.4*s,y-0.4);c.bezierCurveTo(x+3*s,y-2.6,x-2.4*s,y-2.2,x-4.2*s,y+1.4);c.closePath();c.fillStyle=OL;c.fill();
      // faint lower line on the outer half + crease
      c.beginPath();for(let t=0.175;t<=0.616;t+=0.02){const u=1-t,bx=u*u*u*5.6+3*u*u*t*4+3*u*t*t*-2+t*t*t*-4.4,by=u*u*u*-1+3*u*u*t*3.6+3*u*t*t*4+t*t*t*1.2;c.lineTo(x+bx*s,y+by+0.5);}c.strokeStyle=OL;c.lineWidth=0.9;c.lineCap='round';c.stroke();
      c.beginPath();c.moveTo(x-2*s,y-4.4);c.quadraticCurveTo(x+2*s,y-5.6,x+5*s,y-3.8);c.lineWidth=0.6;c.globalAlpha=.6;c.stroke();c.globalAlpha=1;
      return;}
    const ANIME={anime:0,a_tsuri:0,a_tare:0,a_jito:0}; // eyes stay upright; only the lash shape changes
    if(sh in ANIME){
      const jito=sh==='a_jito';
      c.save();c.translate(x,y);c.rotate(ANIME[sh]*s);c.translate(-x,-y);
      c.save();
      if(jito){c.beginPath();c.rect(x-8,y-1.8,16,12);c.clip();}
      ell(c,x,y+0.6,4.3,5.3);c.fillStyle='#FFFFFF';c.fill();c.clip();
      const g=c.createLinearGradient(0,y-4.5,0,y+5.5);g.addColorStop(0,shade(ch.eye,-0.55));g.addColorStop(0.5,ch.eye);g.addColorStop(1,shade(ch.eye,0.55));
      ell(c,x+0.2*s,y+1,3.7,5);c.fillStyle=g;c.fill();
      ell(c,x+0.2*s,y+0.4,1.7,2.5);c.fillStyle=shade(ch.eye,-0.65);c.fill();
      ell(c,x+0.2*s,y+3.6,2.4,1.2);c.fillStyle=shade(ch.eye,0.7);c.globalAlpha=.85;c.fill();c.globalAlpha=1;
      if(jito){c.fillStyle='#FFFFFF';ell(c,x+1.2,y+1.6,0.8,0.8);c.fill();}
      c.restore();
      if(jito){ // half-closed: flat heavy upper lid
        c.beginPath();c.moveTo(x-4.8*s,y-1.4);c.quadraticCurveTo(x,y-3.4,x+5*s,y-2);c.lineTo(x+6*s,y-0.4);c.lineTo(x+4.4*s,y-0.9);c.quadraticCurveTo(x,y-1.8,x-4.8*s,y-0.2);c.closePath();c.fillStyle=OL;c.fill();
      } else {
        // upper lash: level arc, thicker toward the outer corner, small flick down
        // L = [inner y, outer y, flick x, flick y, flick back y]
        const L={a_tsuri:[-1.6,-3.6,6.2,-4.6,-2.4],a_tare:[-3.2,-1.2,5.8,1.4,0.2]}[sh]||[-2.4,-2.6,6.1,-0.6,-1.3];
        c.beginPath();c.moveTo(x-4.6*s,y+L[0]);c.quadraticCurveTo(x,y-7.6,x+4.9*s,y+L[1]);c.lineTo(x+L[2]*s,y+L[3]);c.lineTo(x+4.4*s,y+L[4]);c.quadraticCurveTo(x,y-5.6,x-4.6*s,y+L[0]+0.8);c.closePath();c.fillStyle=OL;c.fill();
        c.fillStyle='#FFFFFF';ell(c,x-1.1,y-1.6,1.6,1.9,-0.3);c.fill();ell(c,x+1.7,y+2.2,0.75,0.75);c.fill();
      }
      ln(c,[[x-1.2,y+6.2],[x+1.2,y+6.2]],'rgba(58,38,32,.45)',0.8);
      c.restore();
      return;}
    c.fillStyle='#2A1A14';
    if(sh==='dot'){ell(c,x,y,1.9,2.3);c.fill();return;}
    ell(c,x,y,2.5,3.6);c.fill();
    c.fillStyle='#fff';ell(c,x+0.8,y-1.3,0.8,0.9);c.fill();
    if(sh==='tare')ln(c,[[x-3.4*s,y-5.4],[x+2.6*s,y-4.2]],OL,1.5);
  });
  c.fillStyle='rgba(255,105,120,.5)';ell(c,-9.5,-7.5,4,2.3);c.fill();ell(c,17,-7.5,4,2.3);c.fill();
  if(['anime','a_tsuri','a_tare','a_jito','a_kire'].includes(ch.eyeShape)){[-11.5,-9.5,-7.5,15,17,19].forEach(x=>ln(c,[[x+0.7,-9.1],[x-0.5,-6.1]],'rgba(230,80,95,.7)',0.8));}
  if(ch.mouth==='open'){c.beginPath();c.moveTo(0.5,-8.5);c.quadraticCurveTo(4,-2.5,7.5,-8.5);c.closePath();fs(c,'#B8403A');ell(c,4,-5.6,1.8,1.1);c.fillStyle='#F28A8A';c.fill();}
  else if(ch.mouth==='grin'){c.beginPath();c.moveTo(0.6,-8.8);c.lineTo(7.4,-8.8);c.quadraticCurveTo(7.2,-4.4,4,-4.4);c.quadraticCurveTo(0.8,-4.4,0.6,-8.8);c.closePath();c.save();c.clip();c.fillStyle='#B8403A';c.fillRect(-1,-10,10,7);c.fillStyle='#fff';c.fillRect(-1,-10,10,3);c.restore();c.strokeStyle=OL;c.lineWidth=1.4;c.lineJoin='round';c.stroke();}
  else if(ch.mouth==='o'){ell(c,4,-7,1.8,2.2);fs(c,'#B8403A');}
  else if(ch.mouth==='smile'){c.beginPath();c.moveTo(1.4,-8.4);c.quadraticCurveTo(4,-5.4,6.6,-8.4);c.strokeStyle=OL;c.lineWidth=1.5;c.lineCap='round';c.stroke();}
  else if(ch.mouth==='flat'){ln(c,[[2,-7.4],[6,-7.4]],OL,1.5);}
  else if(ch.mouth==='tongue'){c.beginPath();c.moveTo(1.4,-8.2);c.quadraticCurveTo(4,-6,6.6,-8.2);c.strokeStyle=OL;c.lineWidth=1.4;c.lineCap='round';c.stroke();c.beginPath();c.moveTo(2.6,-7.2);c.lineTo(5.4,-7.2);c.quadraticCurveTo(5.4,-4.4,4,-4.4);c.quadraticCurveTo(2.6,-4.4,2.6,-7.2);c.closePath();c.fillStyle='#F2788A';c.fill();c.strokeStyle=OL;c.lineWidth=1.1;c.stroke();ln(c,[[4,-6.9],[4,-5.6]],'#C9506A',0.7);}
  else if(ch.mouth==='fang'){c.beginPath();c.moveTo(0.5,-8.5);c.quadraticCurveTo(4,-2.8,7.5,-8.5);c.closePath();fs(c,'#B8403A');c.beginPath();c.moveTo(5,-8.3);c.lineTo(6.6,-8.3);c.lineTo(5.9,-6.6);c.closePath();c.fillStyle='#fff';c.fill();}
  else if(ch.mouth==='wide'){c.beginPath();c.moveTo(1,-8.6);c.quadraticCurveTo(4,-9.4,7,-8.6);c.quadraticCurveTo(7,-3.6,4,-3.6);c.quadraticCurveTo(1,-3.6,1,-8.6);c.closePath();fs(c,'#B8403A');ell(c,4,-5.2,1.9,1.1);c.fillStyle='#F28A8A';c.fill();}
  else if(ch.mouth==='wavy'){c.beginPath();c.moveTo(1,-7.4);c.quadraticCurveTo(2,-8.8,3,-7.4);c.quadraticCurveTo(4,-6,5,-7.4);c.quadraticCurveTo(6,-8.8,7,-7.4);c.strokeStyle=OL;c.lineWidth=1.4;c.stroke();}
  else{c.beginPath();c.moveTo(2,-8);c.quadraticCurveTo(3.4,-6.4,4.6,-8);c.quadraticCurveTo(5.8,-6.4,7.2,-8);c.strokeStyle=OL;c.lineWidth=1.4;c.stroke();}
  c.restore();
  // accessories
  const a=ch.acc;
  if(a==='pin'){c.save();c.translate(-15,-25);c.rotate(-0.5);rr(c,-4.5,-1.5,9,3,1.5);fs(c,'#FFD25A');c.restore();}
  if(a==='glasses'){[[-5.5,-14],[8.5,-14]].forEach(([x,y])=>{ell(c,x,y,5.8,5.6);c.strokeStyle=OL;c.lineWidth=1.5;c.stroke();});ln(c,[[0.3,-14.5],[2.7,-14.5]],OL,1.5);}
  if(a==='band'){c.beginPath();c.arc(0.5,-21,24.5,Math.PI*1.08,Math.PI*1.92);c.strokeStyle=OL;c.lineWidth=6.4;c.stroke();c.strokeStyle='#FFFFFF';c.lineWidth=3.6;c.stroke();}
  if(a==='knit'){c.beginPath();c.arc(0.5,-28,25,Math.PI,Math.PI*2);c.closePath();fs(c,'#E5534B');rr(c,-25.5,-31,52,7,3.5);fs(c,'#F4F4F4');ell(c,0.5,-55,5,5);fs(c,'#F4F4F4');
    [-14,-6,2,10,18].forEach(x=>ln(c,[[x,-34],[x+1,-46]],shade('#E5534B',-0.25),1.2));}
  if(a==='flower'){c.save();c.translate(-16,-31);for(let i=0;i<5;i++){const q=i*Math.PI*2/5;ell(c,Math.cos(q)*3.6,Math.sin(q)*3.6,2.8,2.8);fs(c,'#FFB7CC');}ell(c,0,0,1.8,1.8);c.fillStyle='#F2B33D';c.fill();c.restore();}
  if(a==='hachimaki'){rr(c,-24.5,-36,50,7.5,3);fs(c,'#FFFFFF');
    c.save();c.translate(23,-32);[[-0.5,1],[0.4,1]].forEach(([r,k])=>{c.save();c.rotate(r);rr(c,0,-2,11,4,2);fs(c,'#FFFFFF');c.restore();});c.restore();
    c.fillStyle='#D8283A';c.font='bold 6px sans-serif';c.textAlign='center';c.textBaseline='middle';c.fillText('合格',0.5,-32);}
  if(a==='nightcap'){c.beginPath();c.moveTo(-25,-30);c.quadraticCurveTo(-18,-58,6,-56);c.quadraticCurveTo(30,-56,36,-34);c.lineTo(31,-33);c.quadraticCurveTo(24,-46,14,-40);c.quadraticCurveTo(24,-34,26,-30);c.closePath();fs(c,'#A08CE0');
    rr(c,-26,-33,53,6.5,3.2);fs(c,'#FFFFFF');ell(c,35,-31,4.4,4.4);fs(c,'#FFFFFF');
    c.fillStyle='#FFF3B0';star(c,-8,-44,2.4);c.fill();star(c,4,-50,1.8);c.fill();}
  if(a==='cat'){[1,-1].forEach(m=>{c.save();c.translate(0.5+m*14,-42);c.scale(m,1);c.rotate(0.25);
    c.beginPath();c.moveTo(-7,4);c.lineTo(2,-13);c.lineTo(8,3);c.closePath();fs(c,ch.hair);
    c.beginPath();c.moveTo(-3.5,2.5);c.lineTo(1.8,-7.5);c.lineTo(5,2);c.closePath();c.fillStyle='#FFB7CC';c.fill();c.restore();});}
  if(a==='ribbon'){c.save();c.translate(15,-44);c.rotate(0.35);
    c.beginPath();c.moveTo(0,0);c.quadraticCurveTo(-10,-12,-13,-2);c.quadraticCurveTo(-10,7,0,0);c.closePath();fs(c,'#E5534B');
    c.beginPath();c.moveTo(0,0);c.quadraticCurveTo(10,-12,13,-2);c.quadraticCurveTo(10,7,0,0);c.closePath();fs(c,'#E5534B');
    ln(c,[[-2,2],[-5,10]],OL,3.6);ln(c,[[-2,2],[-5,10]],'#E5534B',1.8);ln(c,[[2,2],[5,10]],OL,3.6);ln(c,[[2,2],[5,10]],'#E5534B',1.8);
    ell(c,0,0,3,2.8);fs(c,'#F07A70');c.restore();}
  if(a==='wizard'){c.beginPath();c.moveTo(-17,-40);c.quadraticCurveTo(-4,-60,4,-82);c.quadraticCurveTo(10,-70,22,-66);c.quadraticCurveTo(14,-60,18,-40);c.closePath();fs(c,'#2E3F78');
    ell(c,0.5,-39,31,6.5);fs(c,'#2E3F78');rr(c,-16,-46,34,5.5,1.5);fs(c,'#E8C25A');
    c.fillStyle='#FFE27A';star(c,2,-58,3.2);c.fill();star(c,-6,-50,1.8);c.fill();star(c,9,-70,1.6);c.fill();}
  if(a==='phones'){c.beginPath();c.arc(0.5,-22,28,Math.PI*1.05,Math.PI*1.95);c.strokeStyle=OL;c.lineWidth=5.4;c.stroke();c.strokeStyle='#3A3F57';c.lineWidth=3;c.stroke();
    rr(c,-30,-24,8,13,3.5);fs(c,'#7FD0E8');rr(c,23,-24,8,13,3.5);fs(c,'#7FD0E8');}
}
const HIP=-14, SH=-33, NECK=-36;
const REST={legL:0,legR:0,legSY:1,armL:0.08,armR:-0.08,bodyY:0,bodyRot:0,headRot:0,headY:0,breath:0,blink:false,armRX:0};
function drawChar(c,p,debug,ch){
  const part=(x,y,rot,sx,sy,fn,len,col)=>{c.save();c.translate(x,y);c.rotate(rot);c.scale(sx,sy);fn();c.restore();
    if(debug){c.save();c.translate(x,y);c.rotate(rot);c.strokeStyle=col;c.lineWidth=1.8;c.beginPath();c.moveTo(0,0);c.lineTo(0,len);c.stroke();c.restore();}};
  const b=p.breath;
  c.save();c.translate(0,HIP+p.bodyY);c.rotate(p.bodyRot);c.translate(0,-HIP);
  part(0,NECK-1.2*b+p.headY,p.headRot,1,1,()=>drawHairBack(c,ch),0,'#E84C8A');
  c.restore();
  part(-5,HIP,p.legL,1,p.legSY,()=>drawLeg(c,ch),13,'#18A0D8');
  part(5,HIP,p.legR,1,p.legSY,()=>drawLeg(c,ch),13,'#18A0D8');
  c.save();c.translate(0,HIP+p.bodyY);c.rotate(p.bodyRot);c.translate(0,-HIP);
  part(-9.5,SH,p.armL,1,1,()=>drawArm(c,ch),14,'#9B59D0');
  c.save();c.translate(0,HIP);c.scale(1+0.025*b,1+0.035*b);drawTorso(c,ch);c.restore();
  part(9.5+p.armRX,SH,p.armR,1,1,()=>drawArm(c,ch),14,'#9B59D0');
  part(0,NECK-1.2*b+p.headY,p.headRot,1,1,()=>drawHead(c,ch,p.blink),-22,'#E84C8A');
  c.restore();
  if(debug){
    c.fillStyle='#FF2D6F';
    [[-5,HIP],[5,HIP]].forEach(([x,y])=>{ell(c,x,y,2.4,2.4);c.fill();});
    c.save();c.translate(0,HIP+p.bodyY);c.rotate(p.bodyRot);c.translate(0,-HIP);
    [[-9.5,SH],[9.5+p.armRX,SH],[0,NECK-1.2*b+p.headY],[0,HIP]].forEach(([x,y])=>{ell(c,x,y,2.4,2.4);c.fill();});
    c.restore();
  }
}
/* A: the look is baked into one bitmap (like a bought single image) */

const SCHEMA=[
 {tab:'かみ',groups:[
   {key:'style',label:'かみがた',opts:[['bob','ボブ'],['short','ショート'],['spiky','ツンツン'],['pony','ポニーテール'],['twin','ふたつ結び'],['long','ロング'],['wing','ウィングロング'],['bun','お団子'],['braid','おさげ'],['side','サイドテール'],['mash','マッシュ'],['center','センター分け'],['upbang','アップバング'],['twoblock','ツーブロック'],['wolf','ウルフ'],['shichisan','七三分け'],['sport','スポーツ刈り'],['perm','ふわパーマ'],['dread','ドレッド']]},
   {key:'hair',label:'かみの色',colors:PAL.hair}]},
 {tab:'かお',groups:[
   {key:'eyeShape',label:'目',opts:[['anime','キラキラ目'],['a_tsuri','つり目'],['a_tare','たれ目'],['a_jito','ジト目'],['a_kire','切れ長'],['itome','糸目'],['bean','まめ目'],['dot','てん目'],['tare','まめたれ目'],['smile','にっこり']]},
   {key:'eye',label:'目の色',colors:PAL.eye,when:ch=>['anime','a_tsuri','a_tare','a_jito','a_kire'].includes(ch.eyeShape)},
   {key:'mouth',label:'口',opts:[['open','あーん'],['grin','にかっ'],['small','ω'],['o','お'],['smile','にこっ'],['wide','わーい'],['fang','やえば'],['tongue','てへ'],['flat','むっ'],['wavy','ふにゃ']]},
   {key:'skin',label:'はだの色',colors:SKINS.map(s=>s[0])}]},
 {tab:'ふく',groups:[
   {key:'top',label:'上',opts:[['blazer','ブレザー'],['gakuran','学ラン'],['sailor','セーラー'],['hoodie','パーカー'],['jersey','ジャージ']]},
   {key:'topC',label:'上の色',colors:PAL.top},
   {key:'bottom',label:'下',opts:[['plaid','チェックスカート'],['skirt','スカート'],['pants','ズボン']]},
   {key:'bottomC',label:'下の色',colors:PAL.bottom},
   {key:'sock',label:'くつした',colors:PAL.sock,when:ch=>ch.bottom!=='pants'}]}
];
// ガチャで出るきせかえ。rarity 1=N 2=R 3=SR 4=SSR、limited=勉強限定（チケットで引いたときだけ出る）
// komono は ch.acc に key、fuku は ch.outfit に key を入れると着る（fuku は上の服・下の服をまるごと置きかえる）
const ITEMS=[
 {key:'pin',cat:'komono',name:'ヘアピン',rarity:1},
 {key:'glasses',cat:'komono',name:'メガネ',rarity:1},
 {key:'flower',cat:'komono',name:'桜のかみかざり',rarity:1},
 {key:'band',cat:'komono',name:'カチューシャ',rarity:2},
 {key:'knit',cat:'komono',name:'ニット帽',rarity:2},
 {key:'nightcap',cat:'komono',name:'ナイトキャップ',rarity:2},
 {key:'phones',cat:'komono',name:'ヘッドホン',rarity:3},
 {key:'cat',cat:'komono',name:'ねこみみ',rarity:3},
 {key:'ribbon',cat:'komono',name:'大きなリボン',rarity:3},
 {key:'hachimaki',cat:'komono',name:'合格ハチマキ',rarity:3,limited:true},
 {key:'wizard',cat:'komono',name:'魔法使いのぼうし',rarity:4,limited:true},
 {key:'cardigan',cat:'fuku',name:'カーディガン',rarity:1,set:{top:'cardigan',topC:'#E8B27E',bottom:'plaid',bottomC:'#8C90A6',sock:'#2E3550'}},
 {key:'border',cat:'fuku',name:'ボーダーT',rarity:1,set:{top:'border',topC:'#27375F',bottom:'pants',bottomC:'#6E8CB8'}},
 {key:'vest',cat:'fuku',name:'ニットベスト',rarity:2,set:{top:'vest',topC:'#3E8F6E',bottom:'plaid',bottomC:'#6E4A3A',sock:'#272A35'}},
 {key:'pajama',cat:'fuku',name:'夜ふかしパジャマ',rarity:3,set:{top:'pajama',topC:'#A08CE0',bottom:'pants',bottomC:'#A08CE0'}},
 {key:'happi',cat:'fuku',name:'会津のはっぴ',rarity:3,set:{top:'happi',topC:'#27375F',bottom:'pants',bottomC:'#272A35'}},
 {key:'idol',cat:'fuku',name:'ステージ衣装',rarity:4,set:{top:'idol',topC:'#FF8FB5',bottom:'skirt',bottomC:'#FF8FB5',sock:'#FFFFFF'}},
 {key:'robe',cat:'fuku',name:'図書館の魔法使い',rarity:4,limited:true,set:{top:'robe',topC:'#2E3F78',bottom:'pants',bottomC:'#2E3F78'}}
];
const ITEM=Object.fromEntries(ITEMS.map(i=>[i.key,i]));
const ACC_KEYS=['none',...ITEMS.filter(i=>i.cat==='komono').map(i=>i.key)];
const OUTFIT_KEYS=['none',...ITEMS.filter(i=>i.cat==='fuku').map(i=>i.key)];

const KEYS=[];SCHEMA.forEach(t=>t.groups.forEach(g=>KEYS.push(g.key)));
const DEFAULT=(()=>{const p=Object.assign({},PRESETS[0]);delete p.id;delete p.name;p.acc='none';p.outfit='none';return p;})();
function choices(g){return g.opts?g.opts.map(o=>o[0]):g.colors;}
// キャラ作成で選んだ見た目 + 着ているきせかえ（acc / outfit）
function normalize(o){const n={};o=o||{};SCHEMA.forEach(t=>t.groups.forEach(g=>{const v=o[g.key];n[g.key]=choices(g).includes(v)?v:DEFAULT[g.key];}));
  n.acc=ACC_KEYS.includes(o.acc)?o.acc:'none';n.outfit=OUTFIT_KEYS.includes(o.outfit)?o.outfit:'none';return n;}
function random(){const n={};SCHEMA.forEach(t=>t.groups.forEach(g=>{const a=choices(g);n[g.key]=a[Math.floor(Math.random()*a.length)];}));n.acc='none';n.outfit='none';return n;}
// きせかえを着せた見た目（プレビュー用）。key が無ければそのまま
function wear(ch,key){const it=ITEM[key];if(!it)return ch;return Object.assign({},ch,it.cat==='komono'?{acc:key}:{outfit:key});}
// 描くときに fuku の上下で置きかえる
function dressed(ch){const it=ch.outfit&&ITEM[ch.outfit];return it&&it.set?Object.assign({},ch,it.set):ch;}
// ポーズ（キャラデモの「B パーツ+ボーン」の動きと同じ）
//   opts: {phase: 歩きの位相, blink: true/false, greet: true/false}
function pose(state,t,o){o=o||{};const p=Object.assign({},REST);const breath=Math.sin(t*2.4);
  p.breath=state==='walk'?0:breath;p.blink=!!o.blink;
  if(state==='walk'){const ph=o.phase||0,sw=Math.sin(ph);p.legL=sw*0.55;p.legR=-sw*0.55;p.armL=-sw*0.6;p.armR=sw*0.6;
    p.bodyY=-Math.abs(Math.cos(ph))*2.4;p.bodyRot=0.05;p.headRot=Math.sin(ph*2)*0.035;p.headY=Math.abs(Math.cos(ph))*0.8;}
  else if(state==='sit'){p.legL=-1.25;p.legR=-1.15;p.legSY=0.75;p.bodyY=3;
    p.armL=-0.95;p.armR=-1.05+Math.sin(t*9)*0.09;p.armRX=Math.sin(t*9)*0.6; // ペンを動かす
    p.headRot=0.07+Math.sin(t*0.9)*0.04;p.headY=Math.sin(t*2.4-0.6)*0.5;}
  else{p.headRot=Math.sin(t*1.2)*0.03;p.headY=Math.sin(t*2.4-0.7)*0.6;p.armL=0.08+breath*0.03;p.armR=-0.08-breath*0.03;}
  if(o.greet){p.armR=-2.7+Math.sin(t*14)*0.35;p.armRX=0;p.headRot=-0.1;}
  return p;}
const Chara={SCHEMA,PRESETS,DEFAULT,KEYS,ITEMS,ITEM,normalize,random,wear,pose,REST,drawChar:(c,p,ch)=>drawChar(c,p,false,dressed(normalize(ch)))};
if(typeof module!=='undefined'&&module.exports)module.exports=Chara;else root.Chara=Chara;
})(typeof window!=='undefined'?window:globalThis);
