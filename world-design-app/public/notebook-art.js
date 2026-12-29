// All drawings use the gate's green roofs, limestone, red flags and brass.
// Keep the scenery still between updates to the text or the download meter.
export const drawings = `
<svg class="nb-art" viewBox="0 0 320 174" fill="none" stroke-linejoin="round" stroke-linecap="round" aria-hidden="true">
  <defs>
    <linearGradient id="nb-sea" x2="0" y2="1">
      <stop stop-color="#83d2c6"/><stop offset="1" stop-color="#c1e5d7"/>
    </linearGradient>
    <linearGradient id="nb-sun" x2="0" y2="1">
      <stop stop-color="#fbc16c"/><stop offset="1" stop-color="#ffe5a3"/>
    </linearGradient>
    <g id="nb-star" fill="#df923c"><path d="M0 -8 Q1 -1 6 0 Q1 1 0 8 Q-1 1 -6 0 Q-1 -1 0 -8"/></g>
    <g id="nb-tower" stroke="#215964" stroke-width="1.8">
      <path fill="#f5cf8e" d="M-11 0v-39h22V0"/>
      <path fill="#fff0bd" stroke="none" d="M-10 -36H4v35H-10Z"/>
      <path fill="#196e71" d="M-15 -39Q-4 -52 0 -64Q4 -52 15 -39Z"/>
      <path stroke="#ffecad" d="M-10 -41L-1 -58"/>
      <path fill="#e77145" d="M0 -63v-15q10 -5 20 0v8q-11 -4 -20 0"/>
      <path stroke="#215964" d="M-12 -35h24M-12 -16h24"/>
      <path fill="#347b80" d="M-5 -21v-6a3 3 0 0 1 6 0v6Z"/>
    </g>
    <g id="nb-tree" stroke="#225f61" stroke-width="2">
      <path fill="#6ba57e" d="M0 -35Q-20 -6 -2 -7Q19 -4 0 -35Z"/>
      <path d="M0 -16V0M-4 -14L0 -10"/>
    </g>
    <g id="nb-cloud" fill="#fffdf2" stroke="#a1c8bb" stroke-width="1.2">
      <path d="M-27 0Q-30 -12 -16 -10Q-9 -32 8 -16Q23 -18 21 -7Q32 -6 30 0Z"/>
    </g>
  </defs>
  <circle cx="159" cy="85" r="73" fill="#efc66d" opacity=".24"/>
  <path d="M43 125C5 69 76 15 166 10S304 92 270 123" stroke="#d2974d" stroke-width="1.6" stroke-dasharray="2 6"/>
  <g class="nb-glints">
    <use href="#nb-star" x="55" y="48"/><use href="#nb-star" x="257" y="20"/>
    <use href="#nb-star" x="282" y="96"/><use href="#nb-star" x="83" y="137"/>
  </g>
  <ellipse cx="160" cy="151" rx="108" ry="9" fill="#498579" opacity=".14"/>
  <g class="nb-drawing nb-outline" stroke="#204e54" stroke-width="2.6">
    <g transform="rotate(6 158 94)">
      <rect x="90" y="20" width="128" height="134" rx="10" fill="#27696a"/>
      <rect x="95" y="17" width="117" height="131" rx="7" fill="#65b5a2"/>
    </g>
    <g transform="rotate(-7 140 83)">
      <rect x="87" y="24" width="132" height="129" rx="8" fill="#22767b"/>
      <rect x="93" y="21" width="120" height="127" rx="5" fill="#e8c78a"/>
      <rect x="93" y="16" width="120" height="126" rx="5" fill="#fff9de"/>
      <path d="M112 17V141" stroke="#dc9675" stroke-width="1.4"/>
      <path d="M97 34H85m12 17H85m12 17H85m12 17H85m12 17H85m12 17H85" stroke-width="6"/>
      <path d="M97 33H85m12 17H85m12 17H85m12 17H85m12 17H85m12 17H85" stroke="#ffce72" stroke-width="3"/>
      <path d="M122 36h63" stroke="#efb04f" stroke-width="8" opacity=".7"/>
      <path d="M120 33h51m6 0h17"/>
      <g stroke-width="3">
        <path d="M120 56l5 -4v13m4 0h-8m-1 19a5 5 0 1 1 9 2l-9 8h10m-10 15q12 -5 7 3l-4 2q10 0 5 6q-3 3 -8 0"/>
        <path class="nb-strokes" pathLength="100" d="M139 56h57m-57 8h40m-40 20h56m-56 9h39m-39 19h55m-55 9h26" stroke="#387e77"/>
      </g>
    </g>
    <g class="nb-pencil">
      <path d="M174 119l4 -19 63 -72q6 -6 14 1t2 13l-64 71Z" fill="#ffc155"/>
      <path d="M242 29l14 12 -11 12 -14 -12Z" fill="#ec805d"/>
      <path d="M231 41l14 12 -6 7 -15 -13Z" fill="#ffeac0"/>
      <path d="M178 100l15 13 -19 6Z" fill="#ffeec1"/>
      <path d="M176 112l5 5 -7 2Z" fill="#285a5e"/>
      <path d="M188 103l43 -50M184 100l42 -47" stroke="#af732b" stroke-width="1.6"/>
    </g>
  </g>
  <g class="nb-drawing nb-lesson" stroke="#264f51" stroke-width="2.6">
    <path d="M106 99l-14 52h9l17 -52m81 0 13 52h9l-10 -52" fill="#b9824d"/>
    <rect x="73" y="26" width="172" height="99" rx="6" fill="#e4a453"/>
    <rect x="80" y="33" width="158" height="83" rx="3" fill="#215c58"/>
    <path d="M91 105h76M96 44v65" stroke="#f7ecc5" stroke-width="1.9"/>
    <path class="nb-strokes" pathLength="100" d="M97 100C119 99 110 74 133 75S150 66 163 52" stroke="#ffcc69" stroke-width="3"/>
    <path d="M155 54l9 -4v9" stroke="#ffcc69"/>
    <path d="M182 58h36m-36 11h26m-26 11h29" stroke="#d0e8c4" stroke-width="3"/>
    <path d="M66 121h183v8H66Z" fill="#f5c078"/>
    <path d="M78 132h57v11H78a6 6 0 0 1 0 -11Z" fill="#e57549"/>
    <path d="M65 143h63v11H65a6 6 0 0 1 0 -11Z" fill="#3e9794"/>
    <path d="M84 137h50m-62 11h55" stroke="#fff4d5" stroke-width="5"/>
    <path d="M206 75v24l-27 40q-6 11 7 11h58q12 0 6 -11l-26 -40V75" fill="#fff6ce"/>
    <path d="M194 120q10 -6 22 0t17 0l13 20q3 6 -4 6h-55q-6 0 -4 -6Z" fill="#55b5a7" stroke="none"/>
    <rect x="201" y="71" width="28" height="8" rx="3" fill="#ffc36e"/>
    <g class="nb-bubbles" fill="#fff1ab" stroke-width="1.6">
      <circle cx="211" cy="60" r="5"/><circle cx="224" cy="46" r="3"/><circle cx="206" cy="35" r="3.5"/>
    </g>
  </g>
  <g class="nb-drawing nb-quiz" stroke="#204e54" stroke-width="2.6">
    <g transform="rotate(-12 129 82)">
      <rect x="78" y="22" width="110" height="124" rx="10" fill="#df8c50"/>
      <rect x="78" y="16" width="110" height="123" rx="10" fill="#ffdf95"/>
      <path d="M99 57a20 20 0 1 1 28 18q-9 4 -9 14" stroke-width="8"/>
      <circle cx="118" cy="105" r="4" fill="#204e54"/>
      <path d="M94 122h66" stroke="#ce8553" stroke-width="3"/>
    </g>
    <g transform="rotate(9 188 97)">
      <rect x="145" y="36" width="100" height="115" rx="9" fill="#348680"/>
      <rect x="145" y="31" width="100" height="114" rx="9" fill="#fff9df"/>
      <path d="M161 51h41" stroke="#edb254" stroke-width="7"/>
      <path d="M184 76h42m-42 22h35m-35 22h42"/>
      <g fill="#d7ede0">
        <circle cx="166" cy="76" r="6"/><circle cx="166" cy="98" r="6"/><circle cx="166" cy="120" r="6"/>
      </g>
      <path class="nb-strokes" pathLength="100" d="M155 94q21 -12 65 -5q23 12 -2 19q-62 6 -63 -10" stroke="#dd763d" stroke-width="3"/>
    </g>
  </g>
  <g class="nb-drawing nb-talk" stroke="#205159" stroke-width="2.6">
    <path d="M69 72V45q0 -20 22 -20h88q20 0 20 20v34q0 15 -18 15h-63l-29 22 4 -22q-24 1 -24 -22Z" fill="#ffdc98"/>
    <path class="nb-strokes" pathLength="100" d="M92 45h81M92 59h68M92 73h38" stroke-width="4"/>
    <path d="M133 81q0 -18 20 -18h82q20 0 20 18v31q0 17 -22 17l3 21 -30 -21h-53q-20 0 -20 -17Z" fill="#36857a"/>
    <path d="M133 77q0 -18 20 -18h82q20 0 20 18v28q0 18 -22 18l3 21 -30 -21h-53q-20 0 -20 -18Z" fill="#fff9df"/>
    <g fill="#2f8277">
      <circle class="nb-dot" cx="169" cy="91" r="6"/>
      <circle class="nb-dot" cx="194" cy="91" r="6"/>
      <circle class="nb-dot" cx="219" cy="91" r="6"/>
    </g>
  </g>
  <g class="nb-drawing nb-island nb-ship">
    <circle cx="106" cy="64" r="35" fill="url(#nb-sun)"/>
    <use href="#nb-cloud" x="72" y="66"/><use href="#nb-cloud" x="249" y="53"/>
    <path d="M30 119q15 -18 45 -21h178q44 6 39 22q6 18 -28 17q-75 32 -211 6q-38 -8 -23 -24Z" fill="url(#nb-sea)"/>
    <g stroke="#275f60" stroke-width="2">
      <path d="M52 110Q76 96 118 93L191 85Q269 93 260 111Q206 137 80 124Z" fill="#d19a5c"/>
      <path fill="#a5bf74" d="M53 107Q118 76 229 88Q289 108 222 114L109 118Q42 117 53 107Z"/>
      <use href="#nb-tree" x="97" y="97"/><use href="#nb-tree" x="234" y="99"/>
      <path d="M117 101V65L173 47L225 65V101Z" fill="#fff0bd"/>
      <path d="M107 65L173 43L232 65H190L173 57L155 65Z" fill="#278481"/>
      <use href="#nb-tower" x="128" y="101"/><use href="#nb-tower" x="212" y="101"/>
      <path d="M157 102V87a13 13 0 0 1 26 0v15M143 77v13m54 -13v13" fill="#346768"/>
      <circle cx="170" cy="60" r="10" fill="#ffdc83"/><path d="M170 54v6l5 2"/>
      <path d="M163 102q-9 10 -31 12q-9 3 -5 9h21q-8 -4 10 -8t20 -13" fill="#ffdf95" stroke="none"/>
      <path d="M66 82Q63 74 54 76M66 82Q66 74 75 76m11 -45 7 4 7 -5" fill="none"/>
      <path d="M74 136q11 4 19 0m59 7h31m48 -10h36" stroke="#fef8da" stroke-width="3"/>
    </g>
    <g class="nb-boat" stroke="#1d5259" stroke-width="2.1">
      <path d="M99 129h49l-10 10h-30Z" fill="#cf7448"/>
      <path d="M122 94v35m0 -32 -20 27h20Z" fill="#fff8de"/><path d="M127 101l15 23h-15Z" fill="#ffbc5a"/>
    </g>
    <path class="nb-route" d="M37 130C74 119 40 157 150 154Q264 153 223 119" stroke="#bb6d39" stroke-dasharray="4 5" stroke-width="2.2"/>
  </g>
  <g class="nb-drawing nb-check" stroke="#21535b" stroke-width="2.7">
    <g transform="rotate(-7 160 88)">
      <rect x="96" y="24" width="123" height="127" rx="10" fill="#2f807c"/>
      <rect x="102" y="29" width="109" height="115" rx="6" fill="#fff9e5"/>
      <path d="M132 24h14a10 10 0 0 1 20 0h14v14h-48Z" fill="#f4af4b"/>
      <circle cx="156" cy="22" r="3" fill="#fffae5"/>
      <path d="M144 59h48m-48 9h31m-31 20h44m-44 10h26m-26 19h45m-45 9h30"/>
      <path class="nb-strokes" pathLength="100" d="M114 60l6 6 13 -15m-19 38 6 6 13 -15m-19 38 6 6 13 -15" stroke="#208971" stroke-width="4"/>
    </g>
    <g class="nb-lens">
      <path stroke-width="13" d="M222 110l27 31"/><path stroke="#e29a4b" stroke-width="8" d="M222 110l27 31"/>
      <circle cx="202" cy="89" r="34" fill="#ffca78"/>
      <circle cx="202" cy="89" r="28" fill="#bee4d5"/>
      <path d="M187 86l11 12 19 -21" stroke="#28766f" stroke-width="5"/>
      <path d="M182 79q4 -8 17 -11" stroke="#ffffef" stroke-width="4"/>
    </g>
  </g>
</svg>`;
