'use strict';
importScripts('geometry.js?v=driver-sd-v1', 'room-shapes.js?v=movable-slices-v1', 'assemblies.js?v=tip-sub-v1',
  'response.js?v=crossover-v1', 'numerical-acoustics.js?v=sub-mute-v1', 'acoustics.js?v=parallel-sweep-v1');

self.onmessage = async event => {
  try {
    const { state, point, frequencies, start } = event.data;
    const numerical = NumericalAcoustics.prepare(state);
    for (let i = 0; i < frequencies.length; i++) {
      const p = await numerical(frequencies[i], point);
      self.postMessage({ index: start + i, power: p.re * p.re + p.im * p.im });
    }
  } catch (error) {
    self.postMessage({ error: error.message });
  }
};
