import { tankDrawing } from './pair-guide';
import { defeatedBoss, ROLES, type Role } from './roles';
import './role-triumph.css';

// The tank and turret badge are the same ones the player will see in the hangar.
function insignia(role:Role){
  return `<svg class="victory-crest" viewBox="0 0 600 300">
    <defs>
      <linearGradient id="medal-gold" x2="0" y2="1">
        <stop stop-color="#fff8b3"/><stop offset=".44" stop-color="#ffd15e"/>
        <stop offset=".75" stop-color="#ffad34"/><stop offset="1" stop-color="#d76819"/>
      </linearGradient>
      <radialGradient id="medal-enamel">
        <stop stop-color="currentColor"/><stop offset=".75" stop-color="#1b4056"/><stop offset="1" stop-color="#0b2036"/>
      </radialGradient>
      <g id="medal-wing" stroke-linejoin="round">
        <path fill="#aa531a" stroke="#361e23" stroke-width="5" d="M231 116 9 63Q18 114 69 128L44 124Q59 159 99 169L79 168Q101 210 206 217Z"/>
        <path fill="url(#medal-gold)" stroke="#fff0a3" stroke-width="3"
          d="M223 112 9 60Q26 106 61 112L205 145ZM205 152 45 120Q59 151 97 158L203 180ZM202 187 82 164Q106 199 199 209Z"/>
        <path fill="#fff9cd" d="M10 61 209 110 36 82ZM46 121 183 149 66 134ZM83 165 163 181 101 175Z"/>
      </g>
      <g id="medal-star" stroke-linejoin="round">
        <path fill="url(#medal-gold)" stroke="#9f471d" stroke-width="6" d="M0-28 9-9 30-6 15 9 19 30 0 20-19 30-15 9-30-6-9-9Z"/>
        <path fill="url(#medal-gold)" stroke="#fff4ae" stroke-width="2" d="M0-31 9-12 30-9 15 6 19 27 0 17-19 27-15 6-30-9-9-12Z"/>
        <path fill="#fffad5" d="M0-30V1L-9-12ZM-29-9 0 1-15 6ZM29-9 0 1 9-12Z"/>
        <path fill="#ef831e" d="M0 1 19 26 0 17ZM0 1-19 26-15 6Z"/>
      </g>
    </defs>
    <g class="victory-wings">
      <use href="#medal-wing"/><use href="#medal-wing" transform="translate(600 0)scale(-1 1)"/>
    </g>
    <circle cx="300" cy="152" r="118" fill="#86391a" stroke="#311f26" stroke-width="5"/>
    <circle cx="300" cy="147" r="118" fill="url(#medal-gold)" stroke="#ffefab" stroke-width="3"/>
    <circle cx="300" cy="147" r="105" fill="url(#medal-enamel)" stroke="#9e531c" stroke-width="4"/>
    <circle cx="300" cy="147" r="97" fill="none" stroke="#ffe69d" stroke-dasharray="2 10" stroke-width="5"/>
    <g class="victory-stars">
      <use href="#medal-star" transform="translate(235 51) rotate(-19) scale(.76)"/>
      <use href="#medal-star" transform="translate(365 51) rotate(19) scale(.76)"/>
      <use href="#medal-star" transform="translate(300 36)"/>
    </g>
    <g class="victory-tank"><g transform="translate(193 77) scale(1.38)">${tankDrawing(role)}</g></g>
    <g class="victory-ribbon" stroke-linejoin="round">
      <path fill="#f29022" stroke="#69321d" stroke-width="5" d="M157 235 65 224 83 254 59 279 159 295 300 265 441 295 541 279 517 254 535 224 443 235Z"/>
      <path fill="#a1441a" d="M157 295 131 271 154 249ZM443 295 469 271 446 249Z"/>
      <path fill="url(#medal-gold)" stroke="#fff3ae" stroke-width="3" d="M126 218Q300 234 474 218L468 273Q300 289 132 273Z"/>
      <text x="300" y="261" fill="#48220f" text-anchor="middle" font-family="Arial, sans-serif" font-size="26" font-weight="1000">${defeatedBoss(role).toUpperCase()}</text>
    </g>
    <path class="victory-glint" fill="#ffffeb" d="M321 7l3 18 16 3-16 3-3 18-3-18-16-3 16-3Z"/>
    <path class="victory-glint" fill="#ffffeb" d="M472 197l3 18 16 3-16 3-3 18-3-18-16-3 16-3Z"/>
  </svg>`;
}

// Two mirrored sprays. Keep the number of moving pieces bounded on phones.
function sparks(){
  return [-1,1].map(side=>Array.from({length:18},(_,i)=>{
    const angle=(i*137.5+side*9)*Math.PI/180;
    const x=side*(42+Math.cos(angle)*27),y=Math.sin(angle)*48-8;
    return `<i style="--x:${(x/100).toFixed(3)}em;--y:${(y/100).toFixed(3)}em;--lag:${(i%5)*65}ms;--turn:${side*(i*31+90)}deg"></i>`;
  }).join('')).join('');
}

export class RoleTriumph {
  private scene?:HTMLElement;
  private timer?:ReturnType<typeof setTimeout>;
  show(role:Role,panel:HTMLDialogElement){
    this.dismiss();
    const scene=this.scene=document.createElement('div');
    scene.className='role-triumph';
    // The persistent status message underneath announces the same reward once.
    scene.setAttribute('aria-hidden','true');
    scene.style.setProperty('--paint',ROLES[role].color);
    scene.innerHTML=`<div class="victory-rays"></div>
      <div class="victory-sparks">${sparks()}</div>
      <div class="victory-award">
        <b>Технология захвачена!</b>
        ${insignia(role)}
        <strong>${ROLES[role].name}</strong>
        <span>Танк открыт для следующего забега</span>
      </div>`;
    // Keep driving on the field. In a talent dialog a tap dismisses the
    // celebration without accidentally choosing a card underneath it.
    if(panel.open){
      panel.append(scene);
      scene.onclick=this.dismiss;
    }else{
      document.body.append(scene);
      document.addEventListener('pointerdown',this.dismiss,{once:true,passive:true});
    }
    this.timer=setTimeout(this.dismiss,3000);
  }
  dismiss=()=>{
    if(!this.scene)return false;
    clearTimeout(this.timer);
    document.removeEventListener('pointerdown',this.dismiss);
    this.scene.remove();
    this.scene=undefined;
    return true;
  };
}
