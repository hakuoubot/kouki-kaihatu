// みんなでパズルの絵（コードで描いたオリジナルの絵。320×320 の SVG）。画面とサーバーで同じものを使う
// サーバーは KEYS（どの絵があるか）と NAMES（完成したときに出す名前）だけ使う
(function (root) {
  const PIC = {
spring:`<defs><linearGradient id="sk" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#8FD0EA"/><stop offset="1" stop-color="#FFF0F5"/></linearGradient></defs>
<rect width="320" height="320" fill="url(#sk)"/>
<circle cx="262" cy="56" r="26" fill="#FFE27A"/><circle cx="262" cy="56" r="38" fill="#FFE27A" opacity=".25"/>
<g fill="#fff" opacity=".9"><ellipse cx="70" cy="50" rx="34" ry="12"/><ellipse cx="92" cy="42" rx="22" ry="12"/><ellipse cx="190" cy="80" rx="26" ry="9"/></g>
<path d="M0 190 Q60 150 120 172 T240 160 T320 176 V320 H0Z" fill="#9BCB8A"/>
<path d="M0 214 Q90 186 170 206 T320 200 V320 H0Z" fill="#7DB96E"/>
<g transform="translate(160 0)">
 <rect x="-62" y="176" width="124" height="34" fill="#B9A58F"/>
 <path d="M-62 176 l8 -6 h108 l8 6z" fill="#8C7766"/>
 <rect x="-44" y="140" width="88" height="34" fill="#fff"/>
 <path d="M-58 142 L0 118 L58 142 Z" fill="#6E8A9E"/>
 <rect x="-30" y="98" width="60" height="22" fill="#fff"/>
 <path d="M-44 100 L0 80 L44 100 Z" fill="#6E8A9E"/>
 <rect x="-18" y="64" width="36" height="18" fill="#fff"/>
 <path d="M-30 66 L0 46 L30 66 Z" fill="#6E8A9E"/>
 <g fill="#3A2E3F" opacity=".7"><rect x="-30" y="150" width="8" height="10"/><rect x="-10" y="150" width="8" height="10"/><rect x="10" y="150" width="8" height="10"/><rect x="24" y="150" width="8" height="10"/><rect x="-16" y="104" width="7" height="9"/><rect x="9" y="104" width="7" height="9"/><rect x="-4" y="70" width="8" height="8"/></g>
 <path d="M-6 46 q6 -8 12 0" fill="none" stroke="#E0B040" stroke-width="3"/>
</g>
<path d="M120 320 Q150 250 160 214 Q170 250 200 320Z" fill="#E9D8C0"/>
${[[40,170,46],[278,168,48],[20,250,40],[300,250,44],[96,236,30],[226,236,32]].map(([x,y,r])=>`<rect x="${x-4}" y="${y}" width="8" height="${r}" fill="#8A5A44"/><circle cx="${x}" cy="${y}" r="${r}" fill="#FFB8CF"/><circle cx="${x-r*.4}" cy="${y-r*.2}" r="${r*.6}" fill="#FFD0DE"/><circle cx="${x+r*.45}" cy="${y+r*.15}" r="${r*.55}" fill="#FF9FBE"/>`).join('')}
${Array.from({length:26},(_,i)=>`<ellipse cx="${(i*53)%320}" cy="${(i*97)%300+10}" rx="3.2" ry="2" fill="#FFC2D6" transform="rotate(${i*33} ${(i*53)%320} ${(i*97)%300+10})"/>`).join('')}`,
snow:`<rect width="320" height="320" fill="#B9CFE2"/>
<path d="M0 150 L60 80 L120 140 L190 60 L260 130 L320 90 V320 H0Z" fill="#E9F1F8"/><path d="M60 80 L75 98 L48 96Z M190 60 L208 82 L172 80Z" fill="#fff"/>
<path d="M0 200 Q160 170 320 200 V320 H0Z" fill="#F4F8FB"/>
<path d="M0 250 Q80 236 160 252 T320 250 V320 H0Z" fill="#6FA8C9"/><path d="M0 262 Q80 252 160 266 T320 262" stroke="#A8D0E6" stroke-width="3" fill="none"/>
<g fill="#7C6E86"><rect x="0" y="178" width="320" height="8"/>${[30,90,150,210,270].map(x=>`<path d="M${x-14} 186 h28 l-6 64 h-16z"/>`).join('')}</g>
<g><rect x="70" y="140" width="150" height="38" rx="10" fill="#7FB7FF"/><rect x="70" y="164" width="150" height="6" fill="#fff"/><rect x="218" y="140" width="20" height="38" rx="8" fill="#5A8FD8"/>
${[82,108,134,160,186].map(x=>`<rect x="${x}" y="148" width="18" height="12" rx="3" fill="#FFF4D6"/>`).join('')}<circle cx="232" cy="168" r="4" fill="#FFE27A"/>
<path d="M70 140 h168 v-4 q-84 -8 -168 0z" fill="#fff"/></g>
${Array.from({length:40},(_,i)=>`<circle cx="${(i*71)%320}" cy="${(i*53)%300}" r="${1.5+(i%3)}" fill="#fff" opacity=".9"/>`).join('')}`,
night:`<defs><linearGradient id="nk" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#1F2850"/><stop offset="1" stop-color="#4A4E86"/></linearGradient></defs><rect width="320" height="320" fill="url(#nk)"/>
${Array.from({length:50},(_,i)=>`<circle cx="${(i*67)%320}" cy="${(i*41)%200}" r="${i%5?1.2:2.2}" fill="#fff" opacity="${.5+(i%4)*.15}"/>`).join('')}
<circle cx="250" cy="62" r="26" fill="#FFF1B8"/><circle cx="262" cy="54" r="24" fill="#1F2850" opacity=".0"/>
<path d="M60 40 l70 34" stroke="#FFF1B8" stroke-width="3" stroke-linecap="round"/><path d="M60 40 l40 19" stroke="#fff" stroke-width="5" stroke-linecap="round" opacity=".5"/>
<path d="M0 220 Q90 180 170 206 T320 196 V320 H0Z" fill="#2B3260"/>
<g>${[[20,240,40,50],[70,230,34,60],[110,248,46,40],[164,236,38,56],[210,244,44,46],[262,232,40,58]].map(([x,y,w,h])=>`<rect x="${x}" y="${y}" width="${w}" height="${h+40}" fill="#232A52"/><path d="M${x-4} ${y} L${x+w/2} ${y-18} L${x+w+4} ${y}Z" fill="#1A2045"/>${[0,1].map(r=>`<rect x="${x+8}" y="${y+10+r*18}" width="9" height="9" fill="#FFD36B"/><rect x="${x+w-17}" y="${y+10+r*18}" width="9" height="9" fill="${r?'#FFD36B':'#3A4170'}"/>`).join('')}`).join('')}</g>`,
summer:`<rect width="320" height="320" fill="#7EC8F0"/><circle cx="60" cy="54" r="22" fill="#FFF3A0"/>
<g fill="#fff"><ellipse cx="220" cy="50" rx="40" ry="16"/><ellipse cx="250" cy="40" rx="26" ry="16"/></g>
<path d="M30 190 L140 70 L180 110 L210 88 L310 190Z" fill="#5E8C6A"/><path d="M140 70 L118 94 L150 92 L162 98Z" fill="#E9F1F8"/>
<path d="M0 190 H320 V320 H0Z" fill="#3E9BC8"/>
<path d="M30 190 L140 70 L180 110 L210 88 L310 190" fill="none"/><path d="M40 196 L150 290 L190 250 L220 270 L300 196Z" fill="#4FA9D3" opacity=".6"/>
${Array.from({length:12},(_,i)=>`<path d="M${(i*57)%300+10} ${206+(i*23)%100} h18" stroke="#BFE6F7" stroke-width="3" stroke-linecap="round"/>`).join('')}
<g transform="translate(200 250)"><path d="M-30 0 h60 l-10 14 h-40z" fill="#fff"/><path d="M-30 0 h60" stroke="#FF7FA8" stroke-width="4"/><path d="M0 0 v-46 l26 40z" fill="#FFC94D"/></g>
<path d="M0 320 V270 Q40 250 70 280 Q90 300 110 320Z" fill="#8FC27A"/>`,
cow:`<rect width="320" height="320" fill="#FFE9C7"/>
${Array.from({length:24},(_,i)=>`<path transform="translate(${(i*61)%320} ${(i*47)%320}) rotate(${i*40})" d="M0 -10 L4 -3 L11 -4 L6 2 L9 9 L0 5 L-9 9 L-6 2 L-11 -4 L-4 -3Z" fill="${['#F08A3C','#E5484D','#FFC94D'][i%3]}" opacity=".8"/>`).join('')}
<ellipse cx="160" cy="278" rx="120" ry="16" fill="#C9A57A" opacity=".5"/>
<g><rect x="70" y="160" width="170" height="100" rx="40" fill="#D8343A"/>${[100,140,190].map(x=>`<circle cx="${x}" cy="196" r="12" fill="#1F1A2B"/><circle cx="${x}" cy="196" r="6" fill="#FFC94D"/>`).join('')}
<rect x="88" y="244" width="22" height="30" rx="6" fill="#B12A30"/><rect x="200" y="244" width="22" height="30" rx="6" fill="#B12A30"/>
<path d="M238 190 q30 -6 24 30" stroke="#1F1A2B" stroke-width="6" fill="none" stroke-linecap="round"/>
<g transform="rotate(-8 92 150)"><rect x="30" y="112" width="92" height="76" rx="30" fill="#D8343A"/><path d="M34 120 q-18 -16 -8 -30 M118 120 q18 -16 8 -30" stroke="#1F1A2B" stroke-width="7" fill="none" stroke-linecap="round"/>
<rect x="40" y="160" width="72" height="26" rx="13" fill="#1F1A2B"/><circle cx="58" cy="140" r="7" fill="#1F1A2B"/><circle cx="96" cy="140" r="7" fill="#1F1A2B"/><circle cx="60" cy="138" r="2" fill="#fff"/><circle cx="98" cy="138" r="2" fill="#fff"/>
<path d="M60 124 q16 -8 34 0" stroke="#FFC94D" stroke-width="4" fill="none"/></g></g>`
};
  const NAMES = { spring: '会津の春 〜お城と桜〜', snow: '雪の日の鉄橋', night: '星の降る夜の町', summer: '夏の湖とヨット', cow: '赤べこと紅葉' };
  const PuzzlePics = { PIC, NAMES, KEYS: Object.keys(NAMES) };
  if (typeof module !== 'undefined' && module.exports) module.exports = PuzzlePics;
  else root.PuzzlePics = PuzzlePics;
})(this);
