import assert from 'node:assert/strict';
import test from 'node:test';
import { forecastMeteorTrack } from '../assets/js/weather-forecast-tile-renderer.js';

test('forecast meteors keep the same date and have separate schedules per tile', () => {
  const track = forecastMeteorTrack(324);
  assert.deepEqual(track, forecastMeteorTrack(324));
  assert.notDeepEqual(track, forecastMeteorTrack(325));
  assert.equal(track.frames.length, 12);
  for (const aspect of [1.1, 2, 3.2]) {
    const { frames, duration } = forecastMeteorTrack(324, aspect);
    let last = 0;
    for (let i = 0; i < frames.length; i += 4) {
      const [start, peak, tail, end] = frames.slice(i, i + 4);
      assert.ok(start.offset > last && end.offset < 1);
      assert.ok((end.offset - start.offset) * duration < 1000);
      assert.ok(start.opacity === 0 && peak.opacity > tail.opacity && end.opacity === 0);
      const position = frame => frame.transform.match(/-?[\d.]+(?=%|deg)/g).map(Number);
      const [x0, y0, angle] = position(start);
      const [x1, y1] = position(end);
      assert.ok(y1 > y0);
      assert.ok(Math.abs(Math.atan2((y1 - y0) * .04, (x1 - x0) * .14 * aspect) * 180 / Math.PI - angle) < 1e-8);
      last = end.offset;
    }
  }
  assert.ok(forecastMeteorTrack(324, 2, 0).frames.every(frame => frame.opacity === 0));
});
