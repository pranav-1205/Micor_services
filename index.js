const axios = require('axios');

// ─── State ────────────────────────────────────────────────────────────────────
let temperature = 4.0;
let battery = 100;
let solarPower = 20;
let solarCharging = false;

// ─── Demo mode flags (change these to trigger scenarios) ──────────────────────
const DEMO = {
  forceHighTemp: false,      // force temperature to spike above 8°C
  forceLowTemp: false,       // force temperature to drop below 2°C
  forceSolarFail: false,     // cut solar to 0 (night/cloud scenario)
  forceBatteryCritical: false, // drain battery to critical (<20%)
  forceNormal: false,        // override everything back to safe range
}

// ─── Solar ────────────────────────────────────────────────────────────────────
function getSolarPower() {
  if (DEMO.forceSolarFail || DEMO.forceLowTemp) return 0;

  const hour = new Date().getHours();
  if (hour >= 6 && hour <= 18) {
    const peak = 12;
    const distance = Math.abs(hour - peak);
    const base = 100 - (distance * 8);
    const fluctuation = (Math.random() - 0.5) * 15;
    return Math.max(0, Math.min(100, base + fluctuation));
  }
  return 0;
}

// ─── Battery ──────────────────────────────────────────────────────────────────
function getBatteryStatus(solar) {
  if (DEMO.forceBatteryCritical) {
    battery = Math.max(0, battery - 2); // fast drain
  } else if (solar > 20) {
    solarCharging = true;
    battery += 0.1;
  } else {
    solarCharging = false;
    battery -= 0.05;
  }

  if (battery > 100) battery = 100;
  if (battery < 0) battery = 0;

  if (battery < 20) console.log('🔋 LOW BATTERY WARNING!');
  if (battery === 0) {
    console.log('🔋 BATTERY DEPLETED — switching to solar!');
    battery = 100;
  }

  return parseFloat(battery.toFixed(1));
}

// ─── Temperature ──────────────────────────────────────────────────────────────
function getNextTemperature() {
  if (DEMO.forceNormal) {
    // Nudge back to safe zone
    temperature += (4.0 - temperature) * 0.3;
    return parseFloat(temperature.toFixed(2));
  }

  if (DEMO.forceHighTemp) {
    // Ramp up to ~10°C and hold
    temperature += 0.4 + Math.random() * 0.2;
    temperature = Math.min(temperature, 12);
    return parseFloat(temperature.toFixed(2));
  }

  if (DEMO.forceLowTemp) {
    // Ramp down to ~0°C and hold
    temperature -= 0.4 + Math.random() * 0.2;
    temperature = Math.max(temperature, 0);
    return parseFloat(temperature.toFixed(2));
  }

  // Normal operation with occasional random spike
  temperature += (Math.random() - 0.5) * 0.5;

  if (Math.random() > 0.92) {
    temperature += 4.0;
    console.log('🚨 RANDOM SPIKE triggered!');
  }

  // Natural cooling/warming bounds (soft — won't mask a real breach)
  if (temperature > 10) temperature -= 0.5;
  if (temperature < 1) temperature += 0.5;
  temperature = Math.min(15, Math.max(0, temperature));

  return parseFloat(temperature.toFixed(2));
}

// ─── Main send loop ───────────────────────────────────────────────────────────
console.log('🌡️  ColdGuard Sensor Simulator Started');
console.log('📡 Sending to http://localhost:4000/api/simulation/sensor-reading');
console.log('');
console.log('📋 DEMO CONTROLS — edit DEMO flags at top of file:');
console.log('   forceHighTemp: true       → spike above 8°C (triggers HIGH alert)');
console.log('   forceLowTemp: true        → drop below 2°C (triggers LOW alert)');
console.log('   forceSolarFail: true      → cut solar to 0');
console.log('   forceBatteryCritical: true → drain battery fast');
console.log('   forceNormal: true         → return to safe range');
console.log('');

async function sendData() {
  const temp = getNextTemperature();
  solarPower = getSolarPower();
  const batteryLevel = getBatteryStatus(solarPower);

  const payload = {
    deviceId: 'sensor-001',
    source: 'sensor-001',          // backend maps this to sensorFeedSource
    temperature: temp,

    solar: {
      power: parseFloat(solarPower.toFixed(1)),
      isGenerating: solarPower > 0,
      status: solarPower > 50
        ? 'OPTIMAL'
        : solarPower > 20
          ? 'LOW'
          : 'NO_POWER',
    },

    battery: {
      level: batteryLevel,
      isCharging: solarCharging,
      status: batteryLevel > 50
        ? 'GOOD'
        : batteryLevel > 20
          ? 'LOW'
          : 'CRITICAL',
      estimatedHours: parseFloat((batteryLevel / 100 * 72).toFixed(1)),
    },

    timestamp: Date.now(),
  };

  // Build a clear status line for the terminal
  const tempFlag = temp > 8 ? ' 🔴 HIGH!' : temp < 2 ? ' 🔵 LOW!' : ' ✅';
  const demoFlag = Object.entries(DEMO).find(([, v]) => v)?.[0] || 'normal';

  try {
    const res = await axios.post(
      'http://localhost:4000/api/simulation/sensor-reading',
      payload
    );

    console.log(
      `[${demoFlag}] ` +
      `🌡️  ${temp}°C${tempFlag} | ` +
      `☀️  ${payload.solar.power}% (${payload.solar.status}) | ` +
      `🔋 ${batteryLevel}% (${solarCharging ? 'CHARGING ⚡' : 'DRAINING'}) | ` +
      `⏱️  ${payload.battery.estimatedHours}hrs | ` +
      `${res.status === 200 ? '📡 OK' : '⚠️  ' + res.status}`
    );
  } catch (err) {
    console.error('❌ Failed to send:', err.message);
  }
}

setInterval(sendData, 2000);