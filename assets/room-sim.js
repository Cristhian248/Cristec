/**
 * CRISTEC - Simulador Interactivo de Ambiente e Iluminación
 * Genera un cuarto arquitectónico con la cantidad exacta de luces configuradas
 * y permite encender y apagar cada luminaria (y clima AC/IR) en tiempo real.
 * Compatible con Node.js (CommonJS) y navegadores web.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    const api = factory();
    root.CristecRoomSim = api;
    root.CRISTEC_ROOM_SIM = api;
  }
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  function clamp(val, min, max) {
    const n = parseInt(val, 10);
    if (Number.isNaN(n)) return min;
    return Math.min(max, Math.max(min, n));
  }

  function getLightCountForElectrica(tipoInstalacion, puntos) {
    const p = clamp(puntos, 1, 3);
    if (tipoInstalacion === 'Interruptores') return p;
    if (tipoInstalacion === 'Ambos') {
      // 1 = 1 luz + 1 enchufe, 2 = 2 luces + 1 enchufe, 3 = 1 luz + 2 enchufes
      return p === 2 ? 2 : 1;
    }
    return 0;
  }

  function getSocketCountForElectrica(tipoInstalacion, puntos) {
    const p = clamp(puntos, 1, 3);
    if (tipoInstalacion === 'Enchufes') return p;
    if (tipoInstalacion === 'Ambos') {
      return p === 3 ? 2 : 1;
    }
    return 0;
  }

  function getLightCountForDomotica(puntos) {
    return clamp(puntos, 1, 3);
  }

  function getLightCountForProduct(product) {
    if (!product) return 0;
    if (product.kind === 'switch' || product.kind === 'touch') {
      return clamp(product.modules, 1, 3);
    }
    if (product.kind === 'mixed') {
      return product.modules === 2 ? 2 : 1;
    }
    return 0;
  }

  function getSocketCountForProduct(product) {
    if (!product) return 0;
    if (product.kind === 'socket') return clamp(product.modules, 1, 3);
    if (product.kind === 'mixed') return product.modules === 3 ? 2 : 1;
    return 0;
  }

  function syncRoomState(prevState, config) {
    const cfg = config || {};
    const lightCount = clamp(cfg.lightCount != null ? cfg.lightCount : 0, 0, 3);
    const acEnabled = Boolean(cfg.acEnabled);
    const socketCount = clamp(cfg.socketCount != null ? cfg.socketCount : 0, 0, 3);
    const prevLights = prevState && Array.isArray(prevState.lights) ? prevState.lights : [];
    const lights = [];

    for (let i = 0; i < lightCount; i++) {
      if (i < prevLights.length) {
        lights.push(Boolean(prevLights[i]));
      } else {
        // Newly added lights start ON so the user sees them immediately and can toggle them
        lights.push(true);
      }
    }

    let acOn = false;
    if (acEnabled) {
      if (prevState && prevState.acEnabled) {
        acOn = Boolean(prevState.acOn);
      } else {
        acOn = true;
      }
    }

    return {
      lightCount: lightCount,
      lights: lights,
      acEnabled: acEnabled,
      acOn: acOn,
      socketCount: socketCount
    };
  }

  function toggleLight(roomState, index) {
    if (!roomState || !Array.isArray(roomState.lights)) return roomState;
    if (index < 0 || index >= roomState.lights.length) return roomState;
    const nextLights = roomState.lights.slice();
    nextLights[index] = !nextLights[index];
    return Object.assign({}, roomState, { lights: nextLights });
  }

  function toggleAllLights(roomState) {
    if (!roomState || !Array.isArray(roomState.lights) || roomState.lights.length === 0) return roomState;
    const anyOn = roomState.lights.some(Boolean);
    const nextLights = roomState.lights.map(function () { return !anyOn; });
    return Object.assign({}, roomState, { lights: nextLights });
  }

  function toggleAc(roomState) {
    if (!roomState || !roomState.acEnabled) return roomState;
    return Object.assign({}, roomState, { acOn: !roomState.acOn });
  }

  function getRoomSummary(roomState) {
    const totalLights = roomState && Array.isArray(roomState.lights) ? roomState.lights.length : 0;
    const litCount = roomState && Array.isArray(roomState.lights) ? roomState.lights.filter(Boolean).length : 0;
    const ratio = totalLights > 0 ? litCount / totalLights : 0;
    const acEnabled = Boolean(roomState && roomState.acEnabled);
    const acOn = Boolean(roomState && roomState.acOn);

    let label = '';
    if (totalLights === 0) {
      if (acEnabled) {
        label = acOn ? 'Clima activo · 22°C' : 'Clima en espera';
      } else {
        label = 'Solo tomacorrientes';
      }
    } else if (litCount === 0) {
      label = totalLights === 1 ? 'Luz apagada' : 'Todas las luces apagadas';
    } else if (litCount === totalLights) {
      label = totalLights === 1 ? 'Luz encendida' : 'Todas encendidas (' + totalLights + '/' + totalLights + ')';
    } else {
      label = litCount + ' de ' + totalLights + ' luces encendidas';
    }

    return {
      litCount: litCount,
      totalLights: totalLights,
      ratio: ratio,
      label: label
    };
  }

  function getVeilOpacity(roomState) {
    const summary = getRoomSummary(roomState);
    if (summary.totalLights === 0) {
      return roomState && roomState.acEnabled ? (roomState.acOn ? 0.1 : 0.22) : 0.08;
    }
    if (summary.litCount === 0) return 0.76;
    return Number((0.62 - summary.ratio * 0.56).toFixed(2));
  }

  function getLampLayout(lightCount) {
    if (lightCount === 1) {
      return [{ x: 180, name: 'Luz central' }];
    }
    if (lightCount === 2) {
      return [
        { x: 118, name: 'Luz izquierda' },
        { x: 242, name: 'Luz derecha' }
      ];
    }
    if (lightCount === 3) {
      return [
        { x: 84, name: 'Luz izquierda' },
        { x: 180, name: 'Luz central' },
        { x: 276, name: 'Luz derecha' }
      ];
    }
    return [];
  }

  function renderWallOutletsSVG(socketCount) {
    if (!socketCount || socketCount <= 0) return '';
    const positions = socketCount === 1 ? [102] : socketCount === 2 ? [102, 258] : [74, 180, 286];
    return positions.map(function (x) {
      return `
        <g class="room-wall-outlet" transform="translate(${x}, 151)">
          <rect x="-6" y="-5" width="12" height="10" rx="1.5" fill="#f8f8f3" stroke="#9ea498" stroke-width="0.8"/>
          <circle cx="-2.2" cy="-0.5" r="0.9" fill="#202522"/>
          <circle cx="2.2" cy="-0.5" r="0.9" fill="#202522"/>
          <circle cx="0" cy="2.2" r="0.8" fill="#202522"/>
        </g>`;
    }).join('');
  }

  function renderRoomHTML(roomState, options) {
    const opts = options || {};
    const prefix = opts.idPrefix || 'room';
    const summary = getRoomSummary(roomState);
    const veilOpacity = getVeilOpacity(roomState);
    const lamps = getLampLayout(summary.totalLights);
    const anyOn = summary.litCount > 0;
    const acEnabled = Boolean(roomState && roomState.acEnabled);
    const acOn = Boolean(roomState && roomState.acOn);
    const socketCount = roomState && roomState.socketCount ? roomState.socketCount : 0;

    const lampFixturesSVG = lamps.map(function (lamp, idx) {
      const isOn = Boolean(roomState.lights[idx]);
      const x = lamp.x;
      return `
        <g class="room-lamp ${isOn ? 'is-on' : ''}" data-room-lamp="${idx}" role="button" tabindex="0" aria-pressed="${isOn ? 'true' : 'false'}" aria-label="${lamp.name}: ${isOn ? 'encendida' : 'apagada'}. Tocá para cambiar">
          <title>${lamp.name} (${isOn ? 'Encendida' : 'Apagada'}) — Clic para cambiar</title>
          <!-- Halo superior en techo -->
          <ellipse class="room-ceiling-halo" cx="${x}" cy="24" rx="34" ry="9" fill="url(#${prefix}-halo)"/>
          <!-- Base y cable colgante -->
          <rect x="${x - 7}" y="14" width="14" height="3.5" rx="1.5" fill="#2b322c"/>
          <line x1="${x}" y1="17.5" x2="${x}" y2="31" stroke="#2b322c" stroke-width="1.5"/>
          <!-- Luminaria arquitectónica -->
          <path d="M ${x - 10},31 Q ${x - 12},42 ${x - 14},44 L ${x + 14},44 Q ${x + 12},42 ${x + 10},31 Z" fill="#232924" stroke="#3d463e" stroke-width="0.8"/>
          <ellipse cx="${x}" cy="44" rx="14" ry="3" fill="#1a201b"/>
          <!-- Difusor / foco -->
          <ellipse class="room-lamp-bulb" cx="${x}" cy="44.5" rx="9.5" ry="3.2"/>
          <!-- Etiqueta sutil de circuito -->
          <text class="room-lamp-tag" x="${x}" y="11" text-anchor="middle">L${idx + 1}</text>
          <!-- Zona táctil generosa -->
          <rect x="${x - 28}" y="8" width="56" height="56" fill="transparent"/>
        </g>`;
    }).join('');

    const lightConesSVG = lamps.map(function (lamp, idx) {
      const isOn = Boolean(roomState.lights[idx]);
      const x = lamp.x;
      return `
        <g class="room-light-beam ${isOn ? 'is-on' : ''}" data-room-beam="${idx}" pointer-events="none">
          <polygon class="room-light-cone" points="${x - 11},45 ${x + 11},45 ${x + 76},196 ${x - 76},196" fill="url(#${prefix}-cone)"/>
          <ellipse class="room-floor-pool" cx="${x}" cy="186" rx="58" ry="13" fill="url(#${prefix}-pool)"/>
          <circle class="room-bulb-flare" cx="${x}" cy="45" r="16" fill="url(#${prefix}-flare)"/>
        </g>`;
    }).join('');

    const acSVG = acEnabled ? `
      <g class="room-ac-unit ${acOn ? 'is-on' : ''}" data-room-ac="toggle" role="button" tabindex="0" aria-pressed="${acOn ? 'true' : 'false'}" aria-label="Aire acondicionado: ${acOn ? 'encendido a 22 grados' : 'apagado'}. Tocá para cambiar">
        <title>Control AC / IR (${acOn ? '22°C Encendido' : 'Apagado'}) — Clic para cambiar</title>
        <rect x="236" y="54" width="70" height="20" rx="4" fill="#f4f5ef" stroke="#bfc5b8" stroke-width="1"/>
        <line x1="242" y1="69" x2="300" y2="69" stroke="#8d9589" stroke-width="1.5" stroke-linecap="round"/>
        <circle class="room-ac-led" cx="296" cy="61" r="2"/>
        <text class="room-ac-temp" x="288" y="63.5" text-anchor="end">22°</text>
        <g class="room-ac-flow" pointer-events="none">
          <path d="M 248,74 Q 243,88 238,99" fill="none" stroke="#38bdf8" stroke-width="1.5" stroke-linecap="round" stroke-dasharray="4 4"/>
          <path d="M 268,74 Q 264,90 260,104" fill="none" stroke="#38bdf8" stroke-width="1.5" stroke-linecap="round" stroke-dasharray="4 4"/>
          <path d="M 288,74 Q 285,88 282,99" fill="none" stroke="#38bdf8" stroke-width="1.5" stroke-linecap="round" stroke-dasharray="4 4"/>
        </g>
        <rect x="230" y="48" width="82" height="34" fill="transparent"/>
      </g>` : '';

    const chipsHTML = lamps.map(function (lamp, idx) {
      const isOn = Boolean(roomState.lights[idx]);
      return `<button type="button" class="room-chip ${isOn ? 'is-on' : ''}" data-room-lamp="${idx}" aria-pressed="${isOn ? 'true' : 'false'}" title="${lamp.name}">L${idx + 1}</button>`;
    }).join('');

    const acChipHTML = acEnabled
      ? `<button type="button" class="room-chip room-chip-ac ${acOn ? 'is-on' : ''}" data-room-ac="toggle" aria-pressed="${acOn ? 'true' : 'false'}" title="Alternar aire acondicionado">AC</button>`
      : '';

    const masterBtnHTML = summary.totalLights > 0
      ? `<button type="button" class="room-master-btn" data-room-master="toggle">${anyOn ? 'Apagar' : 'Encender'}</button>`
      : '';

    const hintText = summary.totalLights > 0
      ? 'Tocá las teclas de la placa o las luces del cuarto'
      : acEnabled
        ? 'Tocá el emisor IR o el equipo split para probar'
        : 'Elegí Luz o Mixta para simular encendido';

    return `
      <div class="room-sim ${anyOn ? 'has-lit' : 'is-dark'} ${acOn ? 'has-ac-on' : ''}" data-lit-count="${summary.litCount}" data-total-lights="${summary.totalLights}" data-ac-on="${acOn ? 'true' : 'false'}">
        <div class="room-viewport">
          <svg class="room-svg" viewBox="0 0 360 220" role="img" aria-label="Cuarto interactivo con ${summary.totalLights} ${summary.totalLights === 1 ? 'luz' : 'luces'}: ${summary.label}">
            <defs>
              <linearGradient id="${prefix}-ceil" x1="0%" y1="0%" x2="0%" y2="100%">
                <stop offset="0%" stop-color="#f4f3ec"/>
                <stop offset="100%" stop-color="#e4e3d9"/>
              </linearGradient>
              <linearGradient id="${prefix}-wall" x1="0%" y1="0%" x2="0%" y2="100%">
                <stop offset="0%" stop-color="#efeee6"/>
                <stop offset="100%" stop-color="#e1e0d5"/>
              </linearGradient>
              <linearGradient id="${prefix}-floor" x1="0%" y1="0%" x2="0%" y2="100%">
                <stop offset="0%" stop-color="#ccc9bc"/>
                <stop offset="100%" stop-color="#bab6a7"/>
              </linearGradient>
              <linearGradient id="${prefix}-cone" x1="0%" y1="0%" x2="0%" y2="100%">
                <stop offset="0%" stop-color="#fff2b2" stop-opacity="0.52"/>
                <stop offset="45%" stop-color="#ffe899" stop-opacity="0.22"/>
                <stop offset="100%" stop-color="#ffe184" stop-opacity="0"/>
              </linearGradient>
              <radialGradient id="${prefix}-pool" cx="50%" cy="50%" r="50%">
                <stop offset="0%" stop-color="#fff2b5" stop-opacity="0.38"/>
                <stop offset="65%" stop-color="#ffe899" stop-opacity="0.12"/>
                <stop offset="100%" stop-color="#ffe899" stop-opacity="0"/>
              </radialGradient>
              <radialGradient id="${prefix}-flare" cx="50%" cy="50%" r="50%">
                <stop offset="0%" stop-color="#fffbe0" stop-opacity="0.95"/>
                <stop offset="45%" stop-color="#ffe78c" stop-opacity="0.35"/>
                <stop offset="100%" stop-color="#ffe78c" stop-opacity="0"/>
              </radialGradient>
              <radialGradient id="${prefix}-halo" cx="50%" cy="50%" r="50%">
                <stop offset="0%" stop-color="#fff4bf" stop-opacity="0.42"/>
                <stop offset="100%" stop-color="#fff4bf" stop-opacity="0"/>
              </radialGradient>
            </defs>

            <!-- Geometría arquitectónica del ambiente -->
            <polygon points="0,0 360,0 316,38 44,38" fill="url(#${prefix}-ceil)"/>
            <rect x="44" y="38" width="272" height="130" fill="url(#${prefix}-wall)"/>
            <polygon points="0,0 44,38 44,168 0,214" fill="#dfdfd4"/>
            <polygon points="360,0 316,38 316,168 360,214" fill="#d8d9ce"/>
            <polygon points="44,168 316,168 360,214 360,220 0,220 0,214" fill="url(#${prefix}-floor)"/>

            <!-- Aristas estructurales y zócalo -->
            <line x1="0" y1="0" x2="44" y2="38" stroke="#cbc9be" stroke-width="1"/>
            <line x1="360" y1="0" x2="316" y2="38" stroke="#c5c4b8" stroke-width="1"/>
            <line x1="44" y1="38" x2="316" y2="38" stroke="#cccbc0" stroke-width="1"/>
            <line x1="44" y1="38" x2="44" y2="168" stroke="#c8c7bc" stroke-width="1"/>
            <line x1="316" y1="38" x2="316" y2="168" stroke="#c3c2b7" stroke-width="1"/>
            <rect x="44" y="162" width="272" height="6" fill="#d2d1c6"/>
            <line x1="44" y1="168" x2="316" y2="168" stroke="#b3b1a4" stroke-width="1"/>

            <!-- Líneas sutiles de piso en perspectiva -->
            <line x1="110" y1="168" x2="74" y2="220" stroke="#b8b5a7" stroke-width="0.7" opacity="0.65"/>
            <line x1="180" y1="168" x2="180" y2="220" stroke="#b8b5a7" stroke-width="0.7" opacity="0.65"/>
            <line x1="250" y1="168" x2="286" y2="220" stroke="#b8b5a7" stroke-width="0.7" opacity="0.65"/>

            <!-- Placa de pared representativa en muro izquierdo -->
            <g opacity="0.85">
              <polygon points="14,104 24,107 24,125 14,123" fill="#f7f7f2" stroke="#aeb3a7" stroke-width="0.8"/>
              <line x1="18" y1="110" x2="18" y2="120" stroke="#889084" stroke-width="0.8"/>
            </g>

            <!-- Cuadro minimalista en pared central -->
            <g>
              <rect x="144" y="74" width="72" height="44" fill="#faf9f4" stroke="#2c332d" stroke-width="1.5"/>
              <rect x="151" y="80" width="26" height="32" fill="#dce0d2"/>
              <circle cx="194" cy="96" r="11" fill="#5c6b5e" opacity="0.85"/>
              <line x1="156" y1="104" x2="206" y2="104" stroke="#202522" stroke-width="1"/>
            </g>

            <!-- Mesa auxiliar izquierda -->
            <g>
              <rect x="62" y="146" width="32" height="4" rx="1" fill="#8c7d6b"/>
              <line x1="67" y1="150" x2="65" y2="173" stroke="#363c37" stroke-width="1.8"/>
              <line x1="89" y1="150" x2="91" y2="173" stroke="#363c37" stroke-width="1.8"/>
              <path d="M 74,146 L 75,134 Q 78,131 81,134 L 82,146 Z" fill="#d6d9ce" stroke="#9ea497" stroke-width="0.8"/>
            </g>

            <!-- Sofá arquitectónico central -->
            <g>
              <line x1="120" y1="166" x2="120" y2="176" stroke="#202522" stroke-width="2.4"/>
              <line x1="240" y1="166" x2="240" y2="176" stroke="#202522" stroke-width="2.4"/>
              <rect x="114" y="134" width="132" height="24" rx="4" fill="#465048"/>
              <rect x="110" y="146" width="140" height="21" rx="3" fill="#535e55"/>
              <line x1="180" y1="135" x2="180" y2="166" stroke="#3b443d" stroke-width="1"/>
              <rect x="108" y="142" width="11" height="25" rx="3" fill="#3e4740"/>
              <rect x="241" y="142" width="11" height="25" rx="3" fill="#3e4740"/>
              <!-- Cojín de acento -->
              <rect x="124" y="139" width="18" height="14" rx="2.5" fill="#c9d49d" opacity="0.9"/>
            </g>

            <!-- Planta arquitectónica derecha -->
            <g>
              <path d="M 274,151 L 296,151 L 292,174 L 278,174 Z" fill="#7a786e"/>
              <path d="M 285,151 Q 277,136 271,126" fill="none" stroke="#3d5a45" stroke-width="1.6"/>
              <path d="M 285,151 Q 286,133 287,120" fill="none" stroke="#3d5a45" stroke-width="1.6"/>
              <path d="M 285,151 Q 294,137 300,129" fill="none" stroke="#3d5a45" stroke-width="1.6"/>
              <ellipse cx="271" cy="126" rx="7" ry="4" transform="rotate(-28 271 126)" fill="#4a6b52"/>
              <ellipse cx="287" cy="119" rx="6" ry="9" fill="#53765b"/>
              <ellipse cx="300" cy="129" rx="7" ry="4" transform="rotate(24 300 129)" fill="#44634c"/>
            </g>

            <!-- Tomacorrientes de pared cuando aplica -->
            ${renderWallOutletsSVG(socketCount)}

            <!-- Equipo Split AC / IR cuando está habilitado -->
            ${acSVG}

            <!-- Velo ambiental nocturno reactivo -->
            <rect class="room-night-veil" x="0" y="0" width="360" height="220" fill="#0c120e" style="opacity:${veilOpacity}" pointer-events="none"/>

            <!-- Conos de luz volumétricos por encima del velo -->
            ${lightConesSVG}

            <!-- Luminarias interactivas de techo -->
            ${lampFixturesSVG}
          </svg>
          <div class="room-hint-pill">${hintText}</div>
        </div>
        <div class="room-hud">
          <div class="room-status">
            <span class="room-status-dot" aria-hidden="true"></span>
            <span class="room-status-text">${summary.label}</span>
          </div>
          <div class="room-controls">
            ${chipsHTML}
            ${acChipHTML}
            ${masterBtnHTML}
          </div>
        </div>
      </div>
    `;
  }

  function updateRoomDOM(container, roomState, options) {
    if (!container) return;
    const sig = [
      roomState.lightCount,
      roomState.acEnabled ? 1 : 0,
      roomState.socketCount || 0
    ].join(':');

    const existingSim = container.querySelector('.room-sim');
    if (!existingSim || container.dataset.roomSig !== sig) {
      container.innerHTML = renderRoomHTML(roomState, options);
      container.dataset.roomSig = sig;
      return;
    }

    // In-place reactive update to preserve smooth CSS lighting transitions
    const summary = getRoomSummary(roomState);
    const veilOpacity = getVeilOpacity(roomState);
    const anyOn = summary.litCount > 0;
    const acOn = Boolean(roomState.acEnabled && roomState.acOn);

    existingSim.classList.toggle('has-lit', anyOn);
    existingSim.classList.toggle('is-dark', !anyOn);
    existingSim.classList.toggle('has-ac-on', acOn);
    existingSim.setAttribute('data-lit-count', String(summary.litCount));
    existingSim.setAttribute('data-total-lights', String(summary.totalLights));
    existingSim.setAttribute('data-ac-on', acOn ? 'true' : 'false');

    const svg = existingSim.querySelector('.room-svg');
    if (svg) {
      svg.setAttribute('aria-label', 'Cuarto interactivo con ' + summary.totalLights + ' ' + (summary.totalLights === 1 ? 'luz' : 'luces') + ': ' + summary.label);
    }

    const veil = existingSim.querySelector('.room-night-veil');
    if (veil) veil.style.opacity = String(veilOpacity);

    const statusText = existingSim.querySelector('.room-status-text');
    if (statusText) statusText.textContent = summary.label;

    roomState.lights.forEach(function (isOn, idx) {
      const lamp = existingSim.querySelector('g[data-room-lamp="' + idx + '"]');
      if (lamp) {
        lamp.classList.toggle('is-on', isOn);
        lamp.setAttribute('aria-pressed', isOn ? 'true' : 'false');
      }
      const beam = existingSim.querySelector('[data-room-beam="' + idx + '"]');
      if (beam) {
        beam.classList.toggle('is-on', isOn);
      }
      const chip = existingSim.querySelector('button[data-room-lamp="' + idx + '"]');
      if (chip) {
        chip.classList.toggle('is-on', isOn);
        chip.setAttribute('aria-pressed', isOn ? 'true' : 'false');
      }
    });

    const acUnit = existingSim.querySelector('g[data-room-ac]');
    if (acUnit) {
      acUnit.classList.toggle('is-on', acOn);
      acUnit.setAttribute('aria-pressed', acOn ? 'true' : 'false');
    }
    const acChip = existingSim.querySelector('button[data-room-ac]');
    if (acChip) {
      acChip.classList.toggle('is-on', acOn);
      acChip.setAttribute('aria-pressed', acOn ? 'true' : 'false');
    }

    const masterBtn = existingSim.querySelector('[data-room-master]');
    if (masterBtn) {
      masterBtn.textContent = anyOn ? 'Apagar' : 'Encender';
    }
  }

  function bindRoomInteractions(container, handlers) {
    if (!container || container.dataset.roomBound === '1') return;
    container.dataset.roomBound = '1';

    function handleTrigger(target) {
      const lampEl = target.closest('[data-room-lamp]');
      if (lampEl && container.contains(lampEl)) {
        const idx = parseInt(lampEl.getAttribute('data-room-lamp'), 10);
        if (!Number.isNaN(idx) && handlers.onToggleLight) handlers.onToggleLight(idx);
        return true;
      }
      const masterEl = target.closest('[data-room-master]');
      if (masterEl && container.contains(masterEl)) {
        if (handlers.onToggleAll) handlers.onToggleAll();
        return true;
      }
      const acEl = target.closest('[data-room-ac]');
      if (acEl && container.contains(acEl)) {
        if (handlers.onToggleAc) handlers.onToggleAc();
        return true;
      }
      return false;
    }

    container.addEventListener('click', function (e) {
      handleTrigger(e.target);
    });

    container.addEventListener('keydown', function (e) {
      if (e.key === 'Enter' || e.key === ' ') {
        if (handleTrigger(e.target)) {
          e.preventDefault();
        }
      }
    });
  }

  return {
    getLightCountForElectrica: getLightCountForElectrica,
    getSocketCountForElectrica: getSocketCountForElectrica,
    getLightCountForDomotica: getLightCountForDomotica,
    getLightCountForProduct: getLightCountForProduct,
    getSocketCountForProduct: getSocketCountForProduct,
    syncRoomState: syncRoomState,
    toggleLight: toggleLight,
    toggleAllLights: toggleAllLights,
    toggleAc: toggleAc,
    getRoomSummary: getRoomSummary,
    getVeilOpacity: getVeilOpacity,
    renderRoomHTML: renderRoomHTML,
    updateRoomDOM: updateRoomDOM,
    bindRoomInteractions: bindRoomInteractions
  };
});
