(function () {
  'use strict';
  const audio = document.getElementById('ambient-audio'), button = document.getElementById('ambient-toggle');
  const volume = document.getElementById('ambient-volume'), output = document.getElementById('ambient-volume-value');
  const error = document.getElementById('ambient-error');
  let request = 0;
  function notify(message) { error.textContent = message; error.hidden = !message; }
  function update() {
    const playing = !audio.paused;
    button.textContent = playing ? '❚❚ Pause' : '▶ Lecture';
    button.setAttribute('aria-pressed', String(playing));
    button.setAttribute('aria-label', playing ? "Mettre la musique d'ambiance en pause" : "Lire la musique d'ambiance");
    I18n.refresh();
  }
  function updateVolume() {
    volume.value = Math.round(audio.volume * 100);
    output.value = volume.value + ' %';
  }
  volume.addEventListener('input', () => {
    if (!volume.reportValidity()) return;
    audio.volume = volume.valueAsNumber / 100; updateVolume();
  });
  button.addEventListener('click', async () => {
    const current = ++request;
    if (!audio.paused) { audio.pause(); return; }
    try { await audio.play(); if (current === request) notify(''); }
    catch (failure) {
      if (current === request) notify('Lecture audio impossible : ' + failure.message);
    }
    update();
  });
  audio.addEventListener('play', update);
  audio.addEventListener('pause', update);
  audio.addEventListener('volumechange', updateVolume);
  audio.addEventListener('error', () => notify('Lecture audio impossible : vérifiez que le fichier musical est disponible.'));
  audio.closest('.ambient-box').addEventListener('keydown', event => event.stopPropagation());
  document.addEventListener('languagechange', update);
  updateVolume(); update();
})();
