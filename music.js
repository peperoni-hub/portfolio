// ---------- The gramophone ----------
// Plays a few classical favourites. The recordings stream from Wikimedia
// Commons, so the site itself stays small. Three songs that can't be shared
// freely link to YouTube instead.
(() => {
  const section = document.querySelector('#music');
  if (!section) return;

  const COMMONS = 'https://upload.wikimedia.org/wikipedia/commons/';
  const TRACKS = [
    { title: 'Spring', who: 'Vivaldi · The Four Seasons', file: 'f/ff/Vivaldi_-_Four_Seasons_1_Spring_mvt_1_Allegro_-_John_Harrison_violin.oga' },
    { title: 'Habanera', who: 'Bizet · Carmen', file: 'e/e8/Habanera_%28ISRC_USUAN1100656%29.mp3' },
    { title: 'Moonlight Sonata, 3rd movement', who: 'Beethoven', file: '1/1d/Moonlight_Sonata_Presto.ogg' },
    { title: 'Swan Lake', who: 'Tchaikovsky · Act 2', file: '2/2b/Peter_Ilyich_Tchaikovsky-_Swan_Lake-_Extract_from_Act_2.ogg' },
    { title: 'Ode to Joy', who: 'Beethoven · Symphony No. 9', file: '4/45/Ode_to_Joy_-_Concert_Band_-_United_States_Air_Force_Band_of_the_Rockies.mp3' },
    { title: 'The Barber of Seville', who: 'Rossini · Overture', file: '8/8c/PDP-CH_-_New_York_Philharmonic_-_Arturo_Toscanini_-_The_Barber_of_Seville_-_Gioachino_Rossini_-_Overture_-_Part_1_-_Electrola-ej576-42-846.flac' },
  ];
  const YOUTUBE = [
    { title: "Can't Help Falling in Love", who: 'André Rieu', q: "Andre Rieu Can't Help Falling in Love" },
    { title: 'This Land', who: 'Hans Zimmer', q: 'Hans Zimmer This Land' },
    { title: 'Rush E', who: 'Sheet Music Boss', q: 'Rush E Sheet Music Boss' },
  ];

  // Browsers differ: most play Ogg, Safari needs MP3. Wikimedia keeps an MP3
  // and an Ogg copy of every recording, so pick the one this browser can play.
  const audio = new Audio();
  audio.preload = 'none';
  const canOgg = audio.canPlayType('audio/ogg; codecs="vorbis"') !== '';
  const sources = (file) => {
    const name = file.split('/').pop();
    const copy = (ext) => `${COMMONS}transcoded/${file}/${name}.${ext}`;
    if (file.endsWith('.mp3')) return [COMMONS + file];
    if (file.endsWith('.flac')) return canOgg ? [copy('ogg'), copy('mp3')] : [copy('mp3')];
    return canOgg ? [COMMONS + file, copy('mp3')] : [copy('mp3'), COMMONS + file];
  };

  const gramophone = section.querySelector('.gramophone');
  const list = section.querySelector('.records');
  const nowTitle = section.querySelector('.now-title');
  const nowWho = section.querySelector('.now-who');
  const mini = document.querySelector('.mini-player');
  const miniTitle = mini.querySelector('.mini-title');
  const toggles = document.querySelectorAll('.play-toggle');

  list.innerHTML =
    TRACKS.map((t, i) => `<li><button type="button" data-i="${i}">${t.title} <small>${t.who.split(' · ')[0]}</small></button></li>`).join('') +
    YOUTUBE.map((t) => `<li class="on-youtube"><a href="https://www.youtube.com/results?search_query=${encodeURIComponent(t.q)}" target="_blank" rel="noopener">${t.title} · ${t.who} <small>YouTube ↗</small></a></li>`).join('');
  const buttons = [...list.querySelectorAll('button')];

  let current = 0, tryIndex = 0, started = false;

  function show(i) {
    const t = TRACKS[i];
    nowTitle.textContent = t.title;
    nowWho.textContent = t.who;
    nowWho.classList.remove('music-error');
    miniTitle.textContent = `${t.title} · ${t.who.split(' · ')[0]}`;
    buttons.forEach((b, j) => (j === i ? b.setAttribute('aria-current', 'true') : b.removeAttribute('aria-current')));
  }

  function load(i) {
    current = i;
    tryIndex = 0;
    audio.src = sources(TRACKS[i].file)[0];
    show(i);
  }

  function play() {
    if (!started) {
      started = true;
      mini.hidden = false;
    }
    audio.play().catch(() => {});
  }

  function setLook(playing) {
    gramophone.classList.toggle('is-playing', playing);
    mini.classList.toggle('is-playing', playing);
    toggles.forEach((b) => {
      b.textContent = playing ? '❚❚' : '▶';
      b.setAttribute('aria-label', playing ? 'Pause' : 'Play');
    });
  }

  const toggle = () => (audio.paused ? play() : audio.pause());

  audio.addEventListener('play', () => setLook(true));
  audio.addEventListener('pause', () => setLook(false));
  // When a record ends, the next one starts
  audio.addEventListener('ended', () => {
    load((current + 1) % TRACKS.length);
    play();
  });
  // If one copy of a recording won't load, try the other one before giving up
  audio.addEventListener('error', () => {
    const copies = sources(TRACKS[current].file);
    if (++tryIndex < copies.length) {
      audio.src = copies[tryIndex];
      play();
      return;
    }
    setLook(false);
    nowWho.textContent = "This record won't play right now. Try another one.";
    nowWho.classList.add('music-error');
  });

  buttons.forEach((b) => b.addEventListener('click', () => {
    const i = Number(b.dataset.i);
    if (i === current && audio.src) return toggle();
    load(i);
    play();
  }));
  toggles.forEach((b) => b.addEventListener('click', toggle));
  gramophone.addEventListener('click', toggle);
  gramophone.addEventListener('keydown', (event) => {
    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault();
      toggle();
    }
  });

  load(0);

  // ---------- A blue butterfly that follows the mouse below the field ----------
  const fly = document.querySelector('.flutter');
  const hero = document.querySelector('.hero');
  if (!fly || matchMedia('(prefers-reduced-motion: reduce)').matches || !matchMedia('(pointer: fine)').matches) return;
  let tx = 0, ty = 0, x = 0, y = 0, tilt = 0, shown = false, running = false;
  document.addEventListener('pointermove', (event) => {
    // The field already has its own butterfly, so this one stays below it
    const below = !hero || hero.getBoundingClientRect().bottom < event.clientY;
    tx = event.clientX + 18;
    ty = event.clientY - 22;
    if (below && !shown) { x = tx; y = ty; }
    shown = below;
    fly.classList.toggle('is-shown', below);
    if (below && !running) { running = true; requestAnimationFrame(follow); }
  });
  document.addEventListener('pointerleave', () => { shown = false; fly.classList.remove('is-shown'); });
  function follow(time) {
    const dx = tx - x, dy = ty - y;
    x += dx * 0.06;
    y += dy * 0.06 + Math.sin(time / 220) * 0.6;
    tilt += (dx * 0.5 - tilt) * 0.1;
    fly.style.transform = `translate(${x - 17}px, ${y - 14}px) rotate(${Math.max(-30, Math.min(30, tilt))}deg)`;
    if (shown || Math.abs(dx) + Math.abs(dy) > 1) requestAnimationFrame(follow);
    else running = false;
  }
})();
