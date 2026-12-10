const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.join(__dirname, '..');
const RoomSim = require('../assets/room-sim.js');

test('RoomSim maps electrical, domotics and catalog products to exact light counts', () => {
  assert.equal(RoomSim.getLightCountForElectrica('Interruptores', 1), 1);
  assert.equal(RoomSim.getLightCountForElectrica('Interruptores', 2), 2);
  assert.equal(RoomSim.getLightCountForElectrica('Interruptores', 3), 3);

  assert.equal(RoomSim.getLightCountForElectrica('Ambos', 1), 1);
  assert.equal(RoomSim.getLightCountForElectrica('Ambos', 2), 2);
  assert.equal(RoomSim.getLightCountForElectrica('Ambos', 3), 1);

  assert.equal(RoomSim.getLightCountForElectrica('Enchufes', 1), 0);
  assert.equal(RoomSim.getLightCountForElectrica('Enchufes', 3), 0);

  assert.equal(RoomSim.getLightCountForDomotica(1), 1);
  assert.equal(RoomSim.getLightCountForDomotica(2), 2);
  assert.equal(RoomSim.getLightCountForDomotica(3), 3);

  assert.equal(RoomSim.getLightCountForProduct({ kind: 'switch', modules: 3 }), 3);
  assert.equal(RoomSim.getLightCountForProduct({ kind: 'touch', modules: 2 }), 2);
  assert.equal(RoomSim.getLightCountForProduct({ kind: 'mixed', modules: 2 }), 2);
  assert.equal(RoomSim.getLightCountForProduct({ kind: 'mixed', modules: 3 }), 1);
  assert.equal(RoomSim.getLightCountForProduct({ kind: 'socket', modules: 2 }), 0);
  assert.equal(RoomSim.getLightCountForProduct({ kind: 'ir', modules: 1 }), 0);
});

test('RoomSim state synchronization preserves toggles and handles resizing cleanly', () => {
  const initial = RoomSim.syncRoomState(null, { lightCount: 2, acEnabled: false, socketCount: 0 });
  assert.equal(initial.lightCount, 2);
  assert.deepEqual(initial.lights, [true, true]);

  // Toggle light 0 OFF
  const afterToggle = RoomSim.toggleLight(initial, 0);
  assert.deepEqual(afterToggle.lights, [false, true]);

  // Expanding to 3 lights preserves existing states and turns new light ON
  const expanded = RoomSim.syncRoomState(afterToggle, { lightCount: 3, acEnabled: true, socketCount: 0 });
  assert.deepEqual(expanded.lights, [false, true, true]);
  assert.equal(expanded.acEnabled, true);
  assert.equal(expanded.acOn, true);

  // Toggle AC OFF
  const acOff = RoomSim.toggleAc(expanded);
  assert.equal(acOff.acOn, false);

  // Master toggle turns all remaining ON lights OFF, then all ON
  const allOff = RoomSim.toggleAllLights(acOff);
  assert.deepEqual(allOff.lights, [false, false, false]);
  const allOn = RoomSim.toggleAllLights(allOff);
  assert.deepEqual(allOn.lights, [true, true, true]);

  // Shrinking back to 1 light keeps first element
  const shrunk = RoomSim.syncRoomState(afterToggle, { lightCount: 1, acEnabled: false, socketCount: 1 });
  assert.deepEqual(shrunk.lights, [false]);
  assert.equal(shrunk.socketCount, 1);
});

test('RoomSim renders exact luminaire count, light cones, AC unit, and accessible HUD', () => {
  const state3 = RoomSim.syncRoomState(null, { lightCount: 3, acEnabled: true, socketCount: 0 });
  const toggled = RoomSim.toggleLight(state3, 1);
  const html = RoomSim.renderRoomHTML(toggled, { idPrefix: 'test-room', mode: 'domotica' });

  assert.equal((html.match(/data-room-lamp=/g) || []).length, 6, '3 SVG lamps + 3 HUD chips');
  assert.ok(html.includes('data-lit-count="2"'), 'Tracks 2 lit lamps');
  assert.ok(html.includes('data-total-lights="3"'), 'Tracks 3 total lamps');
  assert.ok(html.includes('data-room-ac="toggle"'), 'Includes interactive AC unit when enabled');
  assert.ok(html.includes('2 de 3 luces encendidas'), 'Shows accurate Spanish status summary');
  assert.ok(html.includes('data-room-master'), 'Includes master toggle button');
});

test('HTML pages load room-sim.js and expose interactive room containers', () => {
  const cotizador = fs.readFileSync(path.join(root, 'cotizador.html'), 'utf8');
  const producto = fs.readFileSync(path.join(root, 'producto.html'), 'utf8');
  const index = fs.readFileSync(path.join(root, 'index.html'), 'utf8');

  assert.ok(cotizador.includes('assets/room-sim.js'), 'cotizador.html loads room-sim.js');
  assert.ok(cotizador.includes('id="room-sim-elec"'), 'cotizador.html has electrical room container');
  assert.ok(cotizador.includes('id="room-sim-auto"'), 'cotizador.html has domotics room container');
  assert.ok(producto.includes('assets/room-sim.js'), 'producto.html loads room-sim.js');
  assert.ok(index.includes('hero-switch-btn') || index.includes('data-hero-light'), 'index.html has interactive hero switches');
});
