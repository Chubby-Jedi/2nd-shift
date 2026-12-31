// Weather is scenery: it changes the light and the street, never the prices.
import * as THREE from 'three';

export const MODES = ['auto', 'clear', 'overcast', 'rain'];
const LOOKS = { clear: [0.22, 0], overcast: [0.95, 0], rain: [1, 1] };
const roll = (n) => { const x = Math.sin(n * 127.1 + 311.7) * 43758.5453; return x - Math.floor(x); };

/** The forecast is fixed per day, so reloading doesn't change the sky. The small hours belong to the evening before. */
export function forecast(day, hour) {
  if (day === 1) return hour > 21 && hour < 23.5 ? 'rain' : 'clear'; // a dry first evening, then show off
  const block = day * 4 + (hour < 6 ? 4 : Math.floor(hour / 6));
  const r = roll(block);
  return r > 0.76 ? 'rain' : r > 0.56 ? 'overcast' : 'clear';
}

export class Weather {
  constructor() { this.cloud = 0.22; this.rain = 0; this.wet = 0; this.first = true; }

  update(mode, day, minutes, dt) {
    const [cloud, rain] = LOOKS[mode === 'auto' || !LOOKS[mode] ? forecast(day, minutes / 60) : mode];
    if (this.first) { this.first = false; this.snap(cloud, rain); return; }
    const ease = (from, to, secs) => from + THREE.MathUtils.clamp(to - from, -dt / secs, dt / secs);
    this.cloud = ease(this.cloud, cloud, 8);
    this.rain = ease(this.rain, this.cloud > 0.7 ? rain : 0, 6);
    this.wet = this.rain > 0.2 ? ease(this.wet, 1, 14) : ease(this.wet, 0, 70); // streets dry slowly
  }

  snap(cloud, rain) { this.cloud = cloud; this.rain = rain; this.wet = rain; }
}
