// Hand-drawn overlays share the notebook's ink, brass and vermilion.
// Keep these out of the bitmap so diagrams can move independently of the map.
export const bay = `
  <div class="atlas-bay">
    <i class="atlas-glint"></i><i class="atlas-glint"></i><i class="atlas-glint"></i>
    <div class="atlas-crossing">
      <svg viewBox="0 0 156 84" fill="none" stroke-linejoin="round" stroke-linecap="round">
        <path d="M5 65q45 -7 92 -1M25 75l68 -3M75 79h26" stroke="#a8f9ee" stroke-width="2" opacity=".65"/>
        <ellipse cx="109" cy="72" rx="39" ry="5" fill="#003742" opacity=".6"/>
        <g class="atlas-skiff" stroke="#653f2d" stroke-width="1.4">
          <path d="M105 65V7" stroke="#805636" stroke-width="3"/>
          <path fill="#ef7842" d="M105 8Q94 4 82 10L90 14L83 18Q93 12 105 16Z"/>
          <path fill="#f7ca80" d="M102 18Q87 40 73 51Q89 49 102 57Z"/>
          <path fill="#fff6d5" d="M102 18Q98 29 95 48L73 51Q88 39 102 18Z"/>
          <path fill="#ffedbf" d="M109 11Q136 35 139 54Q123 50 109 58Q118 32 109 11Z"/>
          <path fill="#dd9956" stroke="none" d="M109 58Q125 53 139 54Q134 48 123 36L122 50Z"/>
          <path fill="#ad5639" d="M70 60Q111 67 147 57L133 70H84Z"/>
          <path stroke="#ffe29d" stroke-width="3" d="M70 60Q111 67 147 57"/>
        </g>
        <path d="M60 70q35 7 77 0l10 -4M119 76l16 -1M45 68h20" stroke="#e2fff4" stroke-width="2.5"/>
      </svg>
    </div>
    <div class="atlas-waypoint">
      <svg viewBox="0 0 160 80" fill="none" stroke="#ffdf95" stroke-linejoin="round">
        <path d="M9 55Q18 23 51 41M109 41Q140 53 151 24" stroke-dasharray="3 5" stroke-width="1.5"/>
        <circle cx="80" cy="40" r="30" stroke-width="1.6"/>
        <circle cx="80" cy="40" r="25" stroke-dasharray="1 4" stroke-width="3"/>
        <path d="M80 2l6 32 32 6-32 6-6 32-6-32-32-6 32-6Z" fill="#ffdb8d"/>
        <path d="M80 2v38h38l-32-6ZM42 40h38v38l-6-32Z" fill="#cf8743" stroke="none"/>
        <g class="atlas-needle">
          <path d="M80 6l6 34-6 34-6-34Z" fill="#fffbe1"/>
          <path d="M80 6l6 34H74Z" fill="#dc6441"/>
          <circle cx="80" cy="40" r="3.5" fill="#164c52"/>
        </g>
      </svg>
    </div>
  </div>
  <div class="atlas-study">
    <svg viewBox="0 0 200 160" fill="none" stroke="currentColor" stroke-width="3.2" stroke-linecap="round" stroke-linejoin="round">
      <defs>
        <radialGradient id="atlas-gold" cx="32%" cy="27%" r="72%">
          <stop stop-color="#fff9d8"/><stop offset=".5" stop-color="#ffda78"/><stop offset="1" stop-color="#d98e3d"/>
        </radialGradient>
        <path id="atlas-star" d="M0 -8Q1 -1 7 0Q1 1 0 8Q-1 1 -7 0Q-1 -1 0 -8Z" fill="#ffe19b" stroke="none"/>
      </defs>
      <g class="atlas-dust">
        <use href="#atlas-star" x="25" y="48"/><use href="#atlas-star" x="165" y="22"/>
        <use href="#atlas-star" x="170" y="129"/><use href="#atlas-star" x="56" y="141"/>
      </g>
      <g class="atlas-figure"></g>
    </svg>
    <div class="atlas-legend"></div>
  </div>`;

function graph(curve) {
  return `
    <path d="M49 128V24m-7 7 7-7 7 7M35 112h135m-7-7 7 7-7 7" stroke-width="2"/>
    <path d="M76 107v5m27-5v5m27-5v5M49 85h5m-5-27h5"/>
    <path class="atlas-ink" pathLength="100" d="${curve}" stroke="#ffda90" stroke-width="4"/>`;
}

export const sketches = {
  pendulum: `
    <path d="M46 22H154M59 12l-9 10m27-10-9 10m27-10-9 10m27-10-9 10m27-10-9 10m27-10-9 10" stroke="#ffdc8c"/>
    <path d="M100 29v111M36 105a100 100 0 0 0 128 0M36 105l64-76 64 76" stroke-dasharray="4 6" stroke-width="2" opacity=".72"/>
    <g class="atlas-pendulum">
      <path d="M100 29v100"/>
      <circle cx="100" cy="129" r="13" fill="url(#atlas-gold)"/>
      <path d="M92 129q1-6 7-8" stroke-width="2.5"/>
    </g>
    <circle cx="100" cy="29" r="6" fill="#d68640"/>`,
  circuit: `
    <path d="M80 55H40v64h120V55h-40" stroke="#81c5b3" stroke-width="5"/>
    <path d="M80 55H40v64h120V55h-40" stroke="#ffde84" stroke-dasharray="2 15" stroke-width="5"/>
    <circle class="atlas-current" cx="80" cy="55" r="4.5" fill="#ffcc59" stroke-width="2"/>
    <rect x="76" y="107" width="48" height="24" rx="4" fill="#245865"/>
    <path d="M111 108h10v22h-10Z" fill="#f59a57" stroke="none"/>
    <path d="M84 119h7m10 0h7m-3.5-3.5v7" stroke-width="2"/>
    <circle cx="100" cy="47" r="24" fill="#c98b41"/>
    <g class="atlas-light" stroke="#ffdd85">
      <circle cx="100" cy="47" r="21" fill="#ffda72"/>
      <path d="M100 13V5M69 21l6 7m-14 9 7 2m63-18-6 7m14 9-7 2"/>
    </g>
    <path d="M94 69l-4-24 10 7 10-7-4 24M89 71h22m-20 7h18m-13 7h8"/>`,
  binary: `
    <g stroke-width="2" fill="#184f5b">
      ${Array.from({length: 7}, (_, i) => '<rect x="' + (10 + i * 26) + '" y="55" width="24" height="37" rx="4"/>').join('')}
    </g>
    <g font-family="Georgia,serif" font-weight="bold" font-size="20" text-anchor="middle" stroke="none" fill="currentColor">
      ${[1, 2, 3, 4, 5, 6, 7].map((n, i) => '<text x="' + (22 + i * 26) + '" y="81">' + n + '</text>').join('')}
    </g>
    <path class="atlas-range" d="M10 101v7h180v-7" stroke="#ffdf95" vector-effect="non-scaling-stroke" stroke-width="2"/>
    <text x="100" y="138" font-size="19" font-weight="bold" text-anchor="middle" fill="#ffe09a" stroke="none">目标 5</text>
    <g class="atlas-search" stroke="#ffdf95">
      <rect x="88" y="55" width="24" height="37" rx="4" fill="#ffc456" fill-opacity=".35"/>
      <path d="M100 23v22m-7-8 7 8 7-8"/>
    </g>`,
  directions: `
    <path d="M43 72l34-12 44 13 35-12 20 56-48 15-50-13-49 14Z" fill="#206971"/>
    <path d="M77 61l1 58m43-45 7 57" opacity=".5" stroke-width="2"/>
    <path d="M52 112l17-19 35 11 31-19" stroke="#ffe085" stroke-dasharray="5 7" stroke-width="4"/>
    <circle cx="52" cy="112" r="4" fill="#ec9e52" stroke-width="2"/>
    <circle class="atlas-walk" cx="52" cy="112" r="5" fill="#ffcb59"/>
    <g class="atlas-pin">
      <path d="M135 80q-21-22-21-35a21 21 0 1 1 42 0q0 13-21 35Z" fill="#df7244"/>
      <circle cx="135" cy="45" r="8" fill="#ffdc8c"/>
    </g>`,
  prism: `
    <path d="M99 26l54 96H45Z" fill="#9ee7de" fill-opacity=".27"/>
    <path d="M99 26l-6 95m-48 1 48-24 60 24" stroke-width="1.6" opacity=".55"/>
    <g class="atlas-rays" stroke-width="4">
      <path d="M10 113l58-33" stroke="#fffdeb"/>
      <path d="M68 80l59-5 61 25" stroke="#ff936c"/>
      <path d="M68 80h62l58 33" stroke="#ffda70"/>
      <path d="M68 80l65 5 55 41" stroke="#9ef3be"/>
      <path d="M68 80l68 10 52 49" stroke="#b9cbff"/>
    </g>`,
  breeze: `
    <path d="M28 25q72 25 144 0M37 29v99m126-99v99" stroke="#ffdd91"/>
    <g class="atlas-laundry">
      <path d="M83 37q17 17 34 0l25 17-13 20-11-7v48H82V67l-11 7-13-20Z" fill="#9cd5bf"/>
      <path d="M84 108h32M78 31v13m44-13v13" stroke="#ffdb83" stroke-width="5"/>
    </g>
    <g class="atlas-wind" stroke-width="2.7">
      <path d="M10 80h49a8 8 0 1 0-8-8M21 91h46a9 9 0 1 1-9 9M133 83h34a8 8 0 1 0-8-8M141 94h46"/>
    </g>`,
  plant: `
    <path d="M58 128Q100 119 142 128M81 136h37" stroke="#ffda95"/>
    <g class="atlas-sprout">
      <path d="M100 124q8-33-6-60M100 113q11-36 29-51"/>
      <path d="M98 91Q43 100 42 39Q98 36 98 91Z" fill="#5bac85"/>
      <path d="M108 78Q89 31 158 25Q155 83 108 78Z" fill="#97c880"/>
      <path d="M98 91L58 54m50 24 35-38M120 66l2-16m-47 22-13 1" stroke-width="2"/>
    </g>
    <g class="atlas-light" stroke="#ffdb7f"><circle cx="85" cy="26" r="9" fill="url(#atlas-gold)"/>
      <path d="M85 6v4m12 4 4-4M69 10l5 5m-8 11h4m31 0h4"/></g>`,
  orbit: `
    <g transform="rotate(-25 100 80)">
      <ellipse cx="100" cy="80" rx="80" ry="34" stroke-dasharray="2 6" stroke-width="2"/>
      <circle cx="100" cy="80" r="44" fill="url(#atlas-gold)"/>
      <path d="M58 66h84m-84 30h84" stroke="#eda455" stroke-width="5"/>
      <path d="M23 69c-28 58 178 58 154 0"/>
    </g>
    <g class="atlas-orbit"><circle cx="100" cy="16" r="8" fill="#75ccb8"/></g>`,
  chemistry: `
    <path d="M76 25h48m-39 0v36l-38 56q-9 15 9 15h88q18 0 9-15l-38-56V25"/>
    <path d="M73 92q10-6 25 0t29 0l18 27q4 6-6 6H61q-10 0-6-6Z" fill="#80ccad" stroke="#bef5cd"/>
    <path d="M78 74h8m-17 13h8m-17 13h8"/>
    <g class="atlas-bubbles" stroke="#ffdb90">
      <circle cx="100" cy="48" r="5"/><circle cx="87" cy="114" r="4"/>
      <circle cx="111" cy="103" r="7"/><circle cx="103" cy="75" r="3"/>
    </g>`,
  geometry: `
    <circle cx="100" cy="80" r="60" stroke-dasharray="3 6" stroke-width="2"/>
    <path d="M25 80h150M100 10v140" stroke-width="1.5" opacity=".7"/>
    <g class="atlas-orbit" stroke="#ffdf95">
      <path d="M40 80l90-52v104Z" fill="#ffdb7a" fill-opacity=".18"/>
      <circle cx="40" cy="80" r="4" fill="#fffacb"/>
      <circle cx="130" cy="28" r="4" fill="#fffacb"/>
      <circle cx="130" cy="132" r="4" fill="#fffacb"/>
    </g>`,
  balance: `
    <path d="M93 84l-12 45m26-45 12 45M62 132h76" stroke="#ffda95" stroke-width="5"/>
    <g class="atlas-balance">
      <path d="M27 74h146" stroke-width="8"/>
      <path d="M37 70V49h24v21m58 0V45h26v25m-25-26V20h24v24" fill="#e79d54"/>
    </g>
    <circle cx="100" cy="74" r="8" fill="url(#atlas-gold)"/>`,
  weather: `
    <g class="atlas-light" stroke="#ffe7a3">
      <circle cx="127" cy="53" r="29" fill="url(#atlas-gold)"/><path d="M127 10v7m34 36h9m-16-27 6-6M94 20l5 5"/>
    </g>
    <path d="M53 90a18 18 0 1 1 3-36 29 29 0 0 1 55-3 24 24 0 0 1 24 39Z" fill="#a4d7ce"/>
    <path class="atlas-rain" d="M68 99l-12 22m39-22-12 22m39-22-12 22" stroke="#9beeda" stroke-width="5"/>`,
  motion: `
    <path d="M14 112h172m-157 0-9 9m30-9-9 9m30-9-9 9m30-9-9 9m30-9-9 9m30-9-9 9m30-9-9 9m30-9-9 9" stroke-width="2"/>
    <g class="atlas-slide">
      <rect x="52" y="62" width="58" height="50" rx="5" fill="#287f7d"/>
      <path d="M57 67l48 40M57 107l48-40" opacity=".5"/>
      <path d="M81 87h64m-10-9 10 9-10 9" stroke="#ffdc8c" stroke-width="5"/>
    </g>`,
  wave: `
    <path d="M22 80h156M62 30v100m76-100v100" stroke-dasharray="2 6" stroke-width="2"/>
    <path class="atlas-ink" pathLength="100" d="M24 80q19-90 38 0t38 0 38 0 38 0" stroke="#ffdb83" stroke-width="5"/>`,
  chart: `
    <path d="M24 123h152"/>
    <g class="atlas-bars" fill="#77bdaa">
      <path d="M36 121V83h20v38m13 0V53h20v68m13 0V69h20v52m13 0V28h20v93"/>
    </g>
    <path class="atlas-ink" pathLength="100" d="M46 71l33-30 33 16 33-41" stroke="#ffda90"/>`,
  linear: graph('M49 98L154 31'),
  quadratic: graph('M59 29Q106 166 153 29'),
  graph: graph('M51 98Q110 94 150 36'),
  fall: `
    <path d="M61 24v103m-6-103h12m-12 12h12m-12 35h12m-12 56h12M39 134h117" stroke-width="2"/>
    <path d="M103 24v94" stroke-dasharray="1 8"/>
    <circle class="atlas-fall" cx="103" cy="24" r="13" fill="url(#atlas-gold)"/>`,
  counting: `
    <path d="M39 35v91m122-91v91M28 126h144M39 50h122M39 80h122M39 110h122"/>
    <g fill="#74c7b3" stroke-width="2">
      <rect x="48" y="38" width="15" height="24" rx="7"/>
      <rect x="48" y="68" width="15" height="24" rx="7"/>
      <rect x="65" y="68" width="15" height="24" rx="7"/>
      <rect x="48" y="98" width="15" height="24" rx="7"/>
      <rect x="65" y="98" width="15" height="24" rx="7"/>
      <rect class="atlas-bead" x="82" y="98" width="15" height="24" rx="7" fill="url(#atlas-gold)"/>
    </g>`,
  lens: `
    <path d="M50 98h88M66 117h53M60 79h81" stroke-dasharray="8 5" opacity=".7"/>
    <g class="atlas-loupe">
      <path d="M112 90l38 38" stroke-width="13"/><path d="M112 90l38 38" stroke="#c07740" stroke-width="6"/>
      <circle cx="89" cy="65" r="36" fill="#8edccf" fill-opacity=".38" stroke="#ffdd90" stroke-width="6"/>
      <path d="M68 60q3-13 17-16"/>
    </g>`,
  gears: `
    <g class="atlas-orbit">
      <circle cx="100" cy="80" r="48" stroke-width="12" stroke="#ffdd90"/>
      <circle cx="100" cy="80" r="56" stroke-width="12" stroke-dasharray="12 17.32" stroke-linecap="butt" stroke="#ffdd90"/>
      <circle cx="100" cy="80" r="16" stroke-width="6"/>
      <path d="M100 64V39m0 57v25M84 80H59m57 0h25" stroke-width="8"/>
    </g>`,
  palette: `
    <path d="M111 32c47 9 51 58 17 52-26-5-24 15-8 22 15 8 7 24-16 26a53 53 0 1 1 7-100Z" fill="#f8d18c"/>
    <circle cx="67" cy="74" r="8" fill="#dd6944"/><circle cx="90" cy="51" r="8" fill="#5596b8"/>
    <circle cx="76" cy="103" r="8" fill="#28917d"/>
    <g class="atlas-brush">
      <path d="M132 96l41-69q5-5 6 3l-37 72Z" fill="#e7aa57"/>
      <path d="M120 126q0-42 22-24 6 12-22 24Z" fill="#c16358"/>
    </g>`,
  code: `
    <rect x="35" y="30" width="130" height="100" rx="11" fill="#154f60" />
    <path d="M35 53h130M49 42h1m12 0h1m12 0h1"/>
    <path d="M75 72 56 88l19 16m50-32 19 16-19 16" stroke="#ffdc90" stroke-width="5"/>
    <path class="atlas-light" d="M108 67l-16 42" stroke="#92e3c6" stroke-width="6"/>`,
  dialogue: `
    <path d="M115 73h33a15 15 0 0 1 15 15v28l8 18-24-10h-32q-17 0-17-16V90Z" fill="#408e85"/>
    <path d="M47 32h63q18 0 18 18v29q0 16-18 16H67l-25 17 5-17q-16 0-16-16V50q0-18 16-18Z" fill="#145760"/>
    <path class="atlas-track" stroke="#ffda90" stroke-width="9" stroke-dasharray="1 19" d="M59 64h60"/>`,
  globe: `
    <g transform="rotate(18 100 75)">
      <circle cx="100" cy="73" r="48" fill="#2d918d"/>
      <path d="M100 14v118m0-118a59 59 0 0 1 0 118" stroke="#ffdf95"/>
      <path d="M53 73h94M61 47q39 15 78 0M61 99q39-15 78 0" stroke-width="2"/>
      <ellipse cx="100" cy="73" rx="24" ry="48" stroke-width="2"/>
      <circle class="atlas-orbit" cx="96" cy="8" r="6" fill="url(#atlas-gold)"/>
    </g>
    <path d="M84 130l-8 10m-17 0h55" stroke="#ffdf95"/>`,
  scroll: `
    <path d="M135 34H61a11 11 0 0 0-11 11v9h71m11 69H55a12 12 0 0 1-12-12v-8h72" fill="#fff6ce" fill-opacity=".3"/>
    <path d="M62 103V46q0-12-11-12m79 89q-12 0-12-13v-7H62M132 34a10 10 0 0 1 10 10v67q0 12-12 12" fill="#c79953" fill-opacity=".27"/>
    <path class="atlas-ink" pathLength="100" d="M79 58h45M79 72h45M79 86h24" stroke="#ffe3a4"/>`,
  journal: `
    <path d="M34 50q35-15 66 3 31-18 66-3v77q-38-11-66 4-28-15-66-4Z" fill="#397c71"/>
    <path d="M39 43q30-18 61 4 31-22 61-4v75q-32-15-61 6-29-21-61-6Z" fill="#ffedc5" fill-opacity=".22"/>
    <path d="M100 47v77M50 60q18-8 36 1M50 76q18-8 36 1M50 92q18-8 28-2"/>
    <path class="atlas-ink" pathLength="100" d="M114 61q18-9 36-1m-36 17q18-9 36-1m-36 17q14-7 26-4" stroke="#ffda90"/>`,
};
