(function () {
  'use strict';

  const { PALETTES, WEATHERS, TAGS, DEMO_SPECS, getPalette, getWeather, getTag } = window.SoundConfig;
  const DB = window.SoundDB;
  const { SfxEngine, AudioRecorder, AudioAnalyzer, AudioPlayer, synthesizeDemoBlob } = window.SoundAudio;
  const Geo = window.SoundGeo;
  const Stamp = window.SoundStamp;

  // ===== App State =====
  const state = {
    activeTab: 'gacha',
    specimens: [],
    gachaOnlyFav: false,
    gachaCurrent: null,
    gachaSpinning: false,

    recordDuration: 5,
    env: { lat: null, lng: null, weather: 'cloudy', temperature: null, locationName: '', detected: false },
    draft: null,

    albumFilterWeather: 'all',
    albumFilterTag: 'all',
    albumOnlyFav: false,
    albumSort: 'desc',
    albumSearch: '',

    mapFilterTag: 'all',
    mapSelected: null,

    detailSpecimen: null,
    editSpecimen: null,
    exportCardStyle: 'stamp',
    vibrateEnabled: true
  };

  const recorder = new AudioRecorder();
  let mapView = null;
  let toastTimer = null;

  // ===== Helper Utilities =====
  const $ = (sel) => document.querySelector(sel);
  const $$ = (sel) => Array.from(document.querySelectorAll(sel));

  function toast(msg, ms = 2400) {
    const el = $('#toast');
    if (!el) return;
    el.textContent = msg;
    el.classList.remove('hidden');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => el.classList.add('hidden'), ms);
  }

  function vibrate(pattern = 18) {
    if (state.vibrateEnabled && navigator.vibrate) {
      try { navigator.vibrate(pattern); } catch (_) {}
    }
  }

  function uuid() {
    return 'sp_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 8);
  }

  function formatBytes(bytes) {
    if (bytes < 1024) return `${bytes} B`;
    if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
    return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
  }

  function updateHeaderStats() {
    const total = state.specimens.length;
    const weathers = new Set(state.specimens.map((s) => s.weather)).size;
    const favs = state.specimens.filter((s) => s.favorite).length;
    $('#header-count').textContent = total;
    $('#stat-total').textContent = total;
    $('#stat-weather').textContent = weathers;
    $('#stat-fav').textContent = favs;
  }

  function getSpecimenById(id) {
    return state.specimens.find((s) => s.id === id) || null;
  }

  // ===== Seed Demo Specimens =====
  async function seedDemos(force = false) {
    const existing = await DB.getAll();
    if (!force && existing.length > 0) return 0;

    let serial = await DB.nextSerial();
    let added = 0;
    const now = Date.now();

    for (const spec of DEMO_SPECS) {
      const blob = await synthesizeDemoBlob(spec.key, spec.duration);
      const analysis = blob ? await AudioAnalyzer.analyze(blob, 40) : {
        waveform: AudioAnalyzer.fallbackWaveform(40),
        duration: spec.duration,
        rms: 0.25,
        brightness: 0.45,
        moodLabel: '柔和城市'
      };
      const item = {
        id: uuid(),
        serial: serial++,
        title: spec.title,
        tag: spec.tag,
        weather: spec.weather,
        temperature: spec.temperature,
        locationName: spec.locationName,
        lat: spec.lat,
        lng: spec.lng,
        duration: analysis.duration || spec.duration,
        createdAt: now - spec.daysAgo * 86400000 - Math.floor(Math.random() * 4 * 3600000),
        paletteId: spec.paletteId,
        moodLabel: analysis.moodLabel,
        waveform: analysis.waveform,
        note: spec.note,
        favorite: added === 0 || added === 3,
        isDemo: true,
        audioBlob: blob,
        mimeType: 'audio/wav'
      };
      await DB.put(item);
      added++;
    }
    await reloadSpecimens();
    return added;
  }

  async function reloadSpecimens() {
    state.specimens = await DB.getAll();
    updateHeaderStats();
    populateCapsulePool();
    renderAlbum();
    renderMapData();
    updateStorageSummary();
  }

  // ===== Navigation Tabs =====
  function switchTab(tab) {
    state.activeTab = tab;
    $$('.tab-view').forEach((v) => v.classList.remove('active'));
    $$('.tab-item').forEach((b) => b.classList.remove('active'));
    const view = $(`#view-${tab}`);
    const btn = $(`.tab-item[data-tab="${tab}"]`);
    if (view) view.classList.add('active');
    if (btn) btn.classList.add('active');

    if (tab === 'map' && mapView) {
      setTimeout(() => {
        if (mapView.mode === 'paper') mapView.renderPaper();
        else if (mapView.leafletMap) mapView.leafletMap.invalidateSize();
      }, 40);
    }
    if (tab === 'record' && !recorder.isRecording) {
      drawIdleScope();
    }
  }

  // ===== View 1: Gacha Capsule Machine =====
  function populateCapsulePool() {
    const pool = $('#capsule-pool');
    if (!pool) return;
    pool.innerHTML = '';

    const colors = state.specimens.length > 0
      ? state.specimens.slice(0, 12).map((s) => getPalette(s.paletteId).primary)
      : PALETTES.map((p) => p.primary);

    const spots = [
      [18, 114, -20], [56, 118, 14], [94, 116, -8], [134, 115, 22], [160, 108, -16],
      [32, 82, 28], [72, 86, -18], [112, 84, 12], [148, 78, -26],
      [54, 52, 8], [98, 50, -14], [132, 54, 18]
    ];

    spots.forEach(([x, y, rot], idx) => {
      const cap = document.createElement('div');
      cap.className = 'pool-cap';
      cap.style.left = `${x}px`;
      cap.style.top = `${y}px`;
      cap.style.transform = `rotate(${rot}deg)`;
      cap.style.setProperty('--cap-color', colors[idx % colors.length]);
      pool.appendChild(cap);
    });
  }

  function triggerGachaDraw() {
    if (state.gachaSpinning) return;
    const pool = state.gachaOnlyFav
      ? state.specimens.filter((s) => s.favorite)
      : state.specimens;

    if (pool.length === 0) {
      toast(state.gachaOnlyFav ? '还没有珍藏的标本，先去邮册点个 ♥ 吧' : '扭蛋机空空如也，先录一段声音吧');
      if (state.specimens.length === 0) switchTab('record');
      return;
    }

    state.gachaSpinning = true;
    const machine = $('#gacha-machine');
    const crank = $('#btn-gacha-crank');
    const drop = $('#dropped-capsule');
    const resultBox = $('#gacha-result');

    drop.classList.add('hidden');
    resultBox.classList.add('hidden');
    machine.classList.add('shaking');
    crank.classList.add('spinning');
    SfxEngine.playCrank();
    vibrate([20, 40, 20]);

    // Pick a random specimen (prefer not repeating the immediate previous one)
    let choices = pool;
    if (pool.length > 1 && state.gachaCurrent) {
      choices = pool.filter((s) => s.id !== state.gachaCurrent.id);
    }
    const picked = choices[Math.floor(Math.random() * choices.length)];

    setTimeout(() => {
      machine.classList.remove('shaking');
      crank.classList.remove('spinning');

      const pal = getPalette(picked.paletteId);
      drop.style.setProperty('--drop-color', pal.primary);
      drop.classList.remove('hidden');
      SfxEngine.playPop();
      vibrate(25);

      state.gachaCurrent = picked;
      state.gachaSpinning = false;

      // Auto open capsule smoothly
      setTimeout(() => revealGachaStamp(picked), 380);
    }, 680);
  }

  function revealGachaStamp(specimen) {
    if (!specimen) return;
    const resultBox = $('#gacha-result');
    const slot = $('#gacha-stamp-slot');
    slot.innerHTML = '';

    const isPlaying = AudioPlayer.activeId === specimen.id && !AudioPlayer.audio.paused;
    const card = Stamp.buildStampElement(specimen, { size: 'lg', isPlaying });
    card.addEventListener('click', (e) => {
      if (e.target.closest('[data-action="play"]')) {
        e.stopPropagation();
        togglePlaySpecimen(specimen);
      } else {
        openDetailModal(specimen);
      }
    });
    slot.appendChild(card);
    resultBox.classList.remove('hidden');
    updateGachaPlayBtn();
  }

  function updateGachaPlayBtn() {
    const btn = $('#btn-gacha-play');
    if (!btn || !state.gachaCurrent) return;
    const playing = AudioPlayer.activeId === state.gachaCurrent.id && !AudioPlayer.audio.paused;
    btn.textContent = playing ? '❚❚ 暂停播放' : '▶ 播放标本';
  }

  // ===== View 2: Live Recorder & Draft Stamp Press =====
  function drawIdleScope() {
    const canvas = $('#live-scope');
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    const W = canvas.width;
    const H = canvas.height;
    ctx.clearRect(0, 0, W, H);
    ctx.strokeStyle = 'rgba(200, 109, 81, 0.32)';
    ctx.lineWidth = 3;
    ctx.beginPath();
    for (let x = 0; x <= W; x += 6) {
      const t = x / W;
      const y = H / 2 + Math.sin(t * Math.PI * 6) * Math.sin(t * Math.PI) * 14;
      if (x === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.stroke();
  }

  function drawLiveScope(byteData) {
    const canvas = $('#live-scope');
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    const W = canvas.width;
    const H = canvas.height;
    ctx.clearRect(0, 0, W, H);

    ctx.lineWidth = 3.5;
    ctx.lineCap = 'round';
    ctx.strokeStyle = '#C86D51';
    ctx.beginPath();
    const slice = W / byteData.length;
    for (let i = 0; i < byteData.length; i++) {
      const v = (byteData[i] - 128) / 128;
      const x = i * slice;
      const y = H / 2 + v * (H * 0.44);
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.stroke();
  }

  function setRecordRing(progress) {
    const ring = $('#rec-ring-fg');
    if (!ring) return;
    const C = 2 * Math.PI * 52;
    ring.style.strokeDashoffset = String(C * (1 - Math.max(0, Math.min(1, progress))));
  }

  function updateEnvStrip() {
    const w = getWeather(state.env.weather);
    const t = state.env.temperature !== null && state.env.temperature !== '' ? ` ${state.env.temperature}°C` : '';
    $('#env-weather-pill').textContent = state.env.detected
      ? `${w.icon} ${w.label}${t}`
      : `${w.icon} 默认天气：${w.label}`;
    $('#env-loc-pill').textContent = state.env.locationName
      ? `📍 ${state.env.locationName}`
      : '📍 未定位（可手动填写）';
  }

  async function refreshEnvironment(showToast = true) {
    if (showToast) toast('正在获取当前定位与天气…', 1800);
    const res = await Geo.detectEnvironment();
    if (res.ok) {
      state.env.lat = res.lat;
      state.env.lng = res.lng;
      if (res.weather) state.env.weather = res.weather;
      if (res.temperature !== null) state.env.temperature = res.temperature;
      if (res.locationName) state.env.locationName = res.locationName;
      state.env.detected = true;
      updateEnvStrip();
      if (state.draft) {
        state.draft.lat = res.lat;
        state.draft.lng = res.lng;
        if (res.weather) {
          state.draft.weather = res.weather;
          $('#draft-weather-row').querySelectorAll('.btn-chip').forEach((b) => {
            b.classList.toggle('active', b.dataset.value === res.weather);
          });
        }
        if (res.temperature !== null) {
          state.draft.temperature = res.temperature;
          $('#draft-temp').value = res.temperature;
        }
        if (res.locationName) {
          state.draft.locationName = res.locationName;
          $('#draft-location').value = res.locationName;
        }
        renderDraftPreview();
      }
      if (showToast) toast('已自动填充天气与位置 ✓');
    } else if (showToast) {
      toast(res.error || '未能获取定位，可手动选择');
    }
  }

  function handleRecordToggle() {
    if (recorder.isRecording) {
      recorder.stop();
      return;
    }

    const shutter = $('#btn-record-toggle');
    const dot = $('#rec-dot');
    const statusText = $('#rec-status-text');
    const timer = $('#rec-timer');

    AudioPlayer.stop();
    shutter.classList.add('is-recording');
    dot.classList.add('recording');
    statusText.textContent = '采录中… 再次点击可提前完成';
    setRecordRing(0);
    vibrate(25);

    recorder.start({
      durationSec: state.recordDuration,
      onWaveform: (data) => drawLiveScope(data),
      onTick: (elapsed, total) => {
        timer.textContent = `${elapsed.toFixed(1)}s / ${total.toFixed(1)}s`;
        setRecordRing(elapsed / total);
      },
      onComplete: async ({ blob, duration, mimeType }) => {
        shutter.classList.remove('is-recording');
        dot.classList.remove('recording');
        statusText.textContent = '准备就绪 · 点击下方圆钮开始';
        timer.textContent = `0.0s / ${state.recordDuration.toFixed(1)}s`;
        setRecordRing(0);
        drawIdleScope();
        vibrate([15, 30, 15]);
        await openDraftEditor(blob, duration, mimeType);
      },
      onError: (err) => {
        shutter.classList.remove('is-recording');
        dot.classList.remove('recording');
        statusText.textContent = '准备就绪 · 点击下方圆钮开始';
        setRecordRing(0);
        drawIdleScope();
        toast(err && err.message ? err.message : '无法开启麦克风，请检查权限或导入音频');
      }
    });
  }

  async function openDraftEditor(blob, rawDuration, mimeType) {
    toast('正在解析声波并调制情绪色…', 1500);
    const analysis = await AudioAnalyzer.analyze(blob, 40);
    const serial = await DB.nextSerial();
    const hour = new Date().getHours();
    const defaultWeather = state.env.detected
      ? state.env.weather
      : (hour >= 19 || hour < 6 ? 'night' : state.env.weather);

    state.draft = {
      id: 'draft_' + Date.now(),
      serial,
      title: `城市声音 №${Stamp.padSerial(serial)}`,
      tag: '街头',
      weather: defaultWeather,
      temperature: state.env.temperature,
      locationName: state.env.locationName || '',
      lat: state.env.lat,
      lng: state.env.lng,
      duration: analysis.duration || rawDuration || 4.0,
      createdAt: Date.now(),
      paletteId: analysis.paletteId || 'terracotta',
      moodLabel: analysis.moodLabel,
      waveform: analysis.waveform,
      note: '',
      favorite: false,
      isDemo: false,
      audioBlob: blob,
      mimeType: mimeType || blob.type || 'audio/webm'
    };

    $('#draft-title').value = state.draft.title;
    $('#draft-location').value = state.draft.locationName;
    $('#draft-temp').value = state.draft.temperature !== null && state.draft.temperature !== undefined ? state.draft.temperature : '';
    $('#draft-note').value = '';
    $('#draft-mood-badge').textContent = `✦ ${state.draft.moodLabel}`;

    renderPalettePicker('#draft-palette-row', state.draft.paletteId, (id) => {
      state.draft.paletteId = id;
      renderDraftPreview();
    });
    renderChipPicker('#draft-tag-row', TAGS.map((t) => ({ value: t.id, label: `${t.icon} ${t.id}` })), state.draft.tag, (val) => {
      state.draft.tag = val;
      renderDraftPreview();
    });
    renderChipPicker('#draft-weather-row', WEATHERS.map((w) => ({ value: w.id, label: `${w.icon} ${w.label}` })), state.draft.weather, (val) => {
      state.draft.weather = val;
      renderDraftPreview();
    });

    renderDraftPreview();
    $('#record-stage').classList.add('hidden');
    $('#draft-stage').classList.remove('hidden');

    // Silently try fetching env if never attempted
    if (!state.env.detected) {
      refreshEnvironment(false);
    }
  }

  function renderDraftPreview() {
    if (!state.draft) return;
    const slot = $('#draft-stamp-preview');
    slot.innerHTML = '';
    const card = Stamp.buildStampElement(state.draft, {
      size: 'lg',
      isPlaying: AudioPlayer.activeId === state.draft.id && !AudioPlayer.audio.paused,
      interactive: false
    });
    const playBtn = card.querySelector('[data-action="play"]');
    if (playBtn) {
      playBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        togglePlaySpecimen(state.draft);
      });
    }
    slot.appendChild(card);
  }

  function renderPalettePicker(containerSel, activeId, onChange) {
    const wrap = $(containerSel);
    wrap.innerHTML = '';
    PALETTES.forEach((p) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `palette-swatch${p.id === activeId ? ' active' : ''}`;
      btn.title = p.name;
      btn.style.background = `linear-gradient(135deg, ${p.bgEnd} 0%, ${p.primary} 100%)`;
      btn.addEventListener('click', () => {
        wrap.querySelectorAll('.palette-swatch').forEach((s) => s.classList.remove('active'));
        btn.classList.add('active');
        onChange(p.id);
      });
      wrap.appendChild(btn);
    });
  }

  function renderChipPicker(containerSel, options, activeVal, onChange) {
    const wrap = $(containerSel);
    wrap.innerHTML = '';
    options.forEach((opt) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `btn-chip${opt.value === activeVal ? ' active' : ''}`;
      btn.dataset.value = opt.value;
      btn.textContent = opt.label;
      btn.addEventListener('click', () => {
        wrap.querySelectorAll('.btn-chip').forEach((b) => b.classList.remove('active'));
        btn.classList.add('active');
        onChange(opt.value);
      });
      wrap.appendChild(btn);
    });
  }

  // ===== View 3: Stamp Album & Filters =====
  function renderAlbumFilters() {
    const wWrap = $('#album-weather-filters');
    wWrap.innerHTML = '';
    const allW = document.createElement('button');
    allW.type = 'button';
    allW.className = `btn-chip${state.albumFilterWeather === 'all' ? ' active' : ''}`;
    allW.textContent = '全部天气';
    allW.addEventListener('click', () => {
      state.albumFilterWeather = 'all';
      renderAlbumFilters();
      renderAlbum();
    });
    wWrap.appendChild(allW);

    WEATHERS.forEach((w) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = `btn-chip${state.albumFilterWeather === w.id ? ' active' : ''}`;
      b.textContent = `${w.icon} ${w.label}`;
      b.addEventListener('click', () => {
        state.albumFilterWeather = w.id;
        renderAlbumFilters();
        renderAlbum();
      });
      wWrap.appendChild(b);
    });

    const tWrap = $('#album-tag-filters');
    tWrap.innerHTML = '';
    const allT = document.createElement('button');
    allT.type = 'button';
    allT.className = `btn-chip${state.albumFilterTag === 'all' ? ' active' : ''}`;
    allT.textContent = '全部标签';
    allT.addEventListener('click', () => {
      state.albumFilterTag = 'all';
      renderAlbumFilters();
      renderAlbum();
    });
    tWrap.appendChild(allT);

    TAGS.forEach((t) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = `btn-chip${state.albumFilterTag === t.id ? ' active' : ''}`;
      b.textContent = `${t.icon} ${t.id}`;
      b.addEventListener('click', () => {
        state.albumFilterTag = t.id;
        renderAlbumFilters();
        renderAlbum();
      });
      tWrap.appendChild(b);
    });
  }

  function getFilteredAlbum() {
    const q = state.albumSearch.trim().toLowerCase();
    let list = state.specimens.filter((s) => {
      if (state.albumFilterWeather !== 'all' && s.weather !== state.albumFilterWeather) return false;
      if (state.albumFilterTag !== 'all' && s.tag !== state.albumFilterTag) return false;
      if (state.albumOnlyFav && !s.favorite) return false;
      if (q) {
        const hay = `${s.title} ${s.locationName} ${s.note} ${s.moodLabel} ${s.tag}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    if (state.albumSort === 'asc') {
      list.sort((a, b) => a.createdAt - b.createdAt);
    } else if (state.albumSort === 'rand') {
      list = [...list].sort(() => Math.random() - 0.5);
    } else {
      list.sort((a, b) => b.createdAt - a.createdAt);
    }
    return list;
  }

  function renderAlbum() {
    const container = $('#album-list');
    if (!container) return;
    const list = getFilteredAlbum();
    container.innerHTML = '';

    if (list.length === 0) {
      container.innerHTML = `
        <div class="empty-state">
          <div class="empty-emoji">📮</div>
          <p>邮册里还没有匹配的标本</p>
          <p style="font-size:12px;">试着切换筛选条件，或者去「录声」采一枚新声音吧</p>
        </div>
      `;
      return;
    }

    if (state.albumSort === 'rand') {
      const grid = document.createElement('div');
      grid.className = 'stamp-grid';
      list.forEach((s) => grid.appendChild(createAlbumCard(s)));
      container.appendChild(grid);
      return;
    }

    // Group by Year-Month postmark headers
    const groups = new Map();
    list.forEach((s) => {
      const d = new Date(s.createdAt);
      const key = `${d.getFullYear()} 年 ${String(d.getMonth() + 1).padStart(2, '0')} 月`;
      if (!groups.has(key)) groups.set(key, []);
      groups.get(key).push(s);
    });

    groups.forEach((items, monthLabel) => {
      const section = document.createElement('div');
      section.className = 'month-group';
      const head = document.createElement('div');
      head.className = 'month-header';
      head.innerHTML = `<span>${monthLabel}</span><span class="month-count">${items.length} 枚</span>`;
      const grid = document.createElement('div');
      grid.className = 'stamp-grid';
      items.forEach((s) => grid.appendChild(createAlbumCard(s)));
      section.appendChild(head);
      section.appendChild(grid);
      container.appendChild(section);
    });
  }

  function createAlbumCard(specimen) {
    const isPlaying = AudioPlayer.activeId === specimen.id && !AudioPlayer.audio.paused;
    const card = Stamp.buildStampElement(specimen, { size: 'sm', isPlaying });
    card.addEventListener('click', (e) => {
      if (e.target.closest('[data-action="play"]')) {
        e.stopPropagation();
        togglePlaySpecimen(specimen);
      } else {
        openDetailModal(specimen);
      }
    });
    return card;
  }

  // ===== View 4: Sound Map =====
  function renderMapFilters() {
    const bar = $('#map-filter-bar');
    if (!bar) return;
    bar.innerHTML = '';
    const all = document.createElement('button');
    all.type = 'button';
    all.className = `btn-chip${state.mapFilterTag === 'all' ? ' active' : ''}`;
    all.textContent = '全部标本';
    all.addEventListener('click', () => {
      state.mapFilterTag = 'all';
      renderMapFilters();
      renderMapData();
    });
    bar.appendChild(all);

    TAGS.forEach((t) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = `btn-chip${state.mapFilterTag === t.id ? ' active' : ''}`;
      b.textContent = `${t.icon} ${t.id}`;
      b.addEventListener('click', () => {
        state.mapFilterTag = t.id;
        renderMapFilters();
        renderMapData();
      });
      bar.appendChild(b);
    });
  }

  function renderMapData() {
    if (!mapView) return;
    const list = state.specimens.filter((s) => state.mapFilterTag === 'all' || s.tag === state.mapFilterTag);
    mapView.setData(list, state.mapSelected ? state.mapSelected.id : null);
    if (state.mapSelected && !list.find((s) => s.id === state.mapSelected.id)) {
      state.mapSelected = null;
      $('#map-preview-card').classList.add('hidden');
    }
  }

  function showMapPreview(specimen) {
    state.mapSelected = specimen;
    const box = $('#map-preview-card');
    if (!specimen) {
      box.classList.add('hidden');
      return;
    }
    const pal = getPalette(specimen.paletteId);
    const w = getWeather(specimen.weather);
    const t = getTag(specimen.tag);
    const isPlaying = AudioPlayer.activeId === specimen.id && !AudioPlayer.audio.paused;

    box.innerHTML = `
      <div class="map-preview-swatch" style="background:${pal.bgEnd};color:${pal.ink};">${t.icon}</div>
      <div class="map-preview-info">
        <h4 class="map-preview-title">${Stamp.escapeHtml(specimen.title)}</h4>
        <div class="map-preview-meta">${w.icon} ${w.label} · ${Stamp.escapeHtml(specimen.locationName || '城市某处')} · ${Stamp.formatShortDate(specimen.createdAt)}</div>
      </div>
      <div class="map-preview-btns">
        <button class="play-circle" id="map-prev-play" type="button" style="width:34px;height:34px;font-size:12px;">${isPlaying ? '❚❚' : '▶'}</button>
        <button class="btn-ghost btn-sm" id="map-prev-open" type="button">详情</button>
      </div>
    `;
    box.classList.remove('hidden');

    $('#map-prev-play').addEventListener('click', () => togglePlaySpecimen(specimen));
    $('#map-prev-open').addEventListener('click', () => openDetailModal(specimen));
  }

  // ===== Audio Playback Sync =====
  function togglePlaySpecimen(specimen) {
    if (!specimen || !specimen.audioBlob) {
      toast('这枚标本暂未包含可播放音频');
      return;
    }
    AudioPlayer.playSpecimen(specimen.id, specimen.audioBlob);
  }

  function syncPlaybackUI(pState) {
    // Update all stamp cards in DOM
    $$('.stamp-card').forEach((card) => {
      const active = pState.playing && card.dataset.id === pState.id;
      card.classList.toggle('playing', active);
      const btn = card.querySelector('[data-action="play"]');
      if (btn) {
        btn.classList.toggle('is-playing', active);
        btn.textContent = active ? '❚❚' : '▶';
      }
    });

    updateGachaPlayBtn();

    // Update draft play button
    const draftBtn = $('#btn-draft-play');
    if (draftBtn && state.draft) {
      const dp = pState.playing && pState.id === state.draft.id;
      draftBtn.textContent = dp ? '❚❚ 暂停试听' : '▶ 试听录音';
    }

    // Update map preview play button
    const mapBtn = $('#map-prev-play');
    if (mapBtn && state.mapSelected) {
      const mp = pState.playing && pState.id === state.mapSelected.id;
      mapBtn.textContent = mp ? '❚❚' : '▶';
    }

    // Update detail modal player
    if (state.detailSpecimen) {
      const dActive = pState.id === state.detailSpecimen.id;
      const playBtn = $('#btn-detail-play');
      playBtn.textContent = (dActive && pState.playing) ? '❚❚' : '▶';
      const dur = (dActive && pState.duration) ? pState.duration : (state.detailSpecimen.duration || 4);
      const cur = dActive ? pState.currentTime : 0;
      const pct = dur > 0 ? Math.min(100, (cur / dur) * 100) : 0;
      $('#detail-progress-fill').style.width = `${pct}%`;
      $('#detail-cur-time').textContent = `${cur.toFixed(1)}s`;
      $('#detail-dur-time').textContent = `${dur.toFixed(1)}s`;
    }
  }

  // ===== Detail Modal =====
  function openDetailModal(specimen) {
    state.detailSpecimen = specimen;
    $('#detail-serial').textContent = `标本 №${Stamp.padSerial(specimen.serial)}`;
    const slot = $('#detail-stamp-slot');
    slot.innerHTML = '';
    const card = Stamp.buildStampElement(specimen, {
      size: 'lg',
      showPlay: false,
      isPlaying: AudioPlayer.activeId === specimen.id && !AudioPlayer.audio.paused,
      interactive: false
    });
    slot.appendChild(card);

    const w = getWeather(specimen.weather);
    const t = getTag(specimen.tag);
    const chips = [
      `🕒 ${Stamp.formatFullTime(specimen.createdAt)}`,
      `${w.icon} ${w.label}${specimen.temperature !== null && specimen.temperature !== '' ? ' ' + specimen.temperature + '°C' : ''}`,
      `${t.icon} ${t.id}`,
      specimen.locationName ? `📍 ${specimen.locationName}` : '📍 未标地点',
      specimen.moodLabel ? `✦ ${specimen.moodLabel}` : ''
    ].filter(Boolean);

    $('#detail-meta-chips').innerHTML = chips.map((c) => `<span class="meta-chip">${Stamp.escapeHtml(c)}</span>`).join('');
    $('#detail-note').textContent = specimen.note || '没有写备注，让声音本身说话。';
    $('#detail-note').style.display = 'block';

    const favBtn = $('#btn-detail-fav');
    favBtn.classList.toggle('is-fav', !!specimen.favorite);
    favBtn.textContent = specimen.favorite ? '♥' : '♡';

    $('#detail-dur-time').textContent = `${(Number(specimen.duration) || 4).toFixed(1)}s`;
    $('#detail-cur-time').textContent = '0.0s';
    $('#detail-progress-fill').style.width = '0%';

    $('#detail-modal').classList.remove('hidden');
    syncPlaybackUI({
      id: AudioPlayer.activeId,
      playing: !AudioPlayer.audio.paused,
      currentTime: AudioPlayer.audio.currentTime || 0,
      duration: AudioPlayer.audio.duration || specimen.duration
    });
  }

  function closeDetailModal() {
    $('#detail-modal').classList.add('hidden');
    state.detailSpecimen = null;
  }

  // ===== Export Share Card Modal =====
  function openExportModal(specimen) {
    if (!specimen) return;
    state.exportSpecimen = specimen;
    renderExportPreview();
    $('#export-modal').classList.remove('hidden');
  }

  function renderExportPreview() {
    if (!state.exportSpecimen) return;
    const canvas = $('#export-canvas');
    Stamp.renderExportCard(canvas, state.exportSpecimen, state.exportCardStyle);
  }

  async function downloadExportCard() {
    const canvas = $('#export-canvas');
    const sp = state.exportSpecimen;
    if (!canvas || !sp) return;
    canvas.toBlob((blob) => {
      if (!blob) return;
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `拾音邮票-NO${Stamp.padSerial(sp.serial)}-${sp.title || 'sound'}.png`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      toast('已保存高清声音明信片 ✓');
    }, 'image/png');
  }

  async function shareExportCard() {
    const canvas = $('#export-canvas');
    const sp = state.exportSpecimen;
    if (!canvas || !sp) return;
    canvas.toBlob(async (blob) => {
      if (!blob) return;
      const file = new File([blob], `sound-stamp-${Stamp.padSerial(sp.serial)}.png`, { type: 'image/png' });
      if (navigator.canShare && navigator.canShare({ files: [file] })) {
        try {
          await navigator.share({
            title: `拾音邮局 · ${sp.title}`,
            text: `分享一枚城市声音邮票：${sp.title}`,
            files: [file]
          });
          return;
        } catch (err) {
          if (err && err.name === 'AbortError') return;
        }
      }
      downloadExportCard();
    }, 'image/png');
  }

  // ===== Edit Metadata Modal =====
  function openEditModal(specimen) {
    state.editSpecimen = { ...specimen };
    $('#edit-title').value = specimen.title || '';
    $('#edit-location').value = specimen.locationName || '';
    $('#edit-temp').value = specimen.temperature !== null && specimen.temperature !== undefined ? specimen.temperature : '';
    $('#edit-note').value = specimen.note || '';

    renderPalettePicker('#edit-palette-row', specimen.paletteId, (id) => {
      state.editSpecimen.paletteId = id;
    });
    renderChipPicker('#edit-tag-row', TAGS.map((t) => ({ value: t.id, label: `${t.icon} ${t.id}` })), specimen.tag, (val) => {
      state.editSpecimen.tag = val;
    });
    renderChipPicker('#edit-weather-row', WEATHERS.map((w) => ({ value: w.id, label: `${w.icon} ${w.label}` })), specimen.weather, (val) => {
      state.editSpecimen.weather = val;
    });

    $('#edit-modal').classList.remove('hidden');
  }

  // ===== Settings & Storage =====
  async function updateStorageSummary() {
    const el = $('#storage-summary');
    if (!el) return;
    const stats = await DB.estimateSize();
    el.textContent = `本地共保存 ${stats.total} 枚标本（自录 ${stats.userCount} 枚 / 示例 ${stats.demoCount} 枚），音频占用约 ${formatBytes(stats.bytes)}。`;
  }

  // ===== Wire Events =====
  function bindEvents() {
    // Bottom nav
    $$('.tab-item').forEach((btn) => {
      btn.addEventListener('click', () => switchTab(btn.dataset.tab));
    });

    // Header SFX toggle
    const updateSfxIcons = () => {
      $('#btn-sfx-toggle .icon-on').classList.toggle('hidden', !SfxEngine.enabled);
      $('#btn-sfx-toggle .icon-off').classList.toggle('hidden', SfxEngine.enabled);
      $('#opt-sfx').checked = SfxEngine.enabled;
    };
    $('#btn-sfx-toggle').addEventListener('click', () => {
      SfxEngine.enabled = !SfxEngine.enabled;
      localStorage.setItem('soundstamp_sfx', SfxEngine.enabled ? '1' : '0');
      updateSfxIcons();
      toast(SfxEngine.enabled ? '已开启交互音效' : '已静音交互音效');
    });

    // Gacha machine controls
    $('#btn-gacha-crank').addEventListener('click', triggerGachaDraw);
    $('#btn-draw-capsule').addEventListener('click', triggerGachaDraw);
    $('#btn-gacha-again').addEventListener('click', triggerGachaDraw);
    $('#dropped-capsule').addEventListener('click', () => {
      if (state.gachaCurrent) revealGachaStamp(state.gachaCurrent);
    });
    $('#btn-gacha-filter').addEventListener('click', () => {
      state.gachaOnlyFav = !state.gachaOnlyFav;
      $('#btn-gacha-filter').classList.toggle('active', state.gachaOnlyFav);
      $('#gacha-mode-label').textContent = state.gachaOnlyFav ? '仅抽珍藏 ♥' : '全部馆藏';
    });
    $('#btn-gacha-play').addEventListener('click', () => {
      if (state.gachaCurrent) togglePlaySpecimen(state.gachaCurrent);
    });
    $('#btn-gacha-detail').addEventListener('click', () => {
      if (state.gachaCurrent) openDetailModal(state.gachaCurrent);
    });

    // Recorder controls
    $$('.dur-pill').forEach((pill) => {
      pill.addEventListener('click', () => {
        if (recorder.isRecording) return;
        $$('.dur-pill').forEach((p) => p.classList.remove('active'));
        pill.classList.add('active');
        state.recordDuration = Number(pill.dataset.dur) || 5;
        $('#rec-timer').textContent = `0.0s / ${state.recordDuration.toFixed(1)}s`;
      });
    });
    $('#btn-record-toggle').addEventListener('click', handleRecordToggle);
    $('#btn-refresh-env').addEventListener('click', () => refreshEnvironment(true));
    $('#btn-draft-geo').addEventListener('click', () => refreshEnvironment(true));

    // Audio file import fallback
    $('#audio-file-input').addEventListener('change', async (e) => {
      const file = e.target.files && e.target.files[0];
      e.target.value = '';
      if (!file) return;
      await openDraftEditor(file, 4.0, file.type || 'audio/mpeg');
    });

    // Draft editor controls
    $('#btn-draft-cancel').addEventListener('click', () => {
      AudioPlayer.stop();
      state.draft = null;
      $('#draft-stage').classList.add('hidden');
      $('#record-stage').classList.remove('hidden');
      drawIdleScope();
    });
    $('#btn-draft-play').addEventListener('click', () => {
      if (state.draft) togglePlaySpecimen(state.draft);
    });
    $('#draft-title').addEventListener('input', (e) => {
      if (state.draft) { state.draft.title = e.target.value; renderDraftPreview(); }
    });
    $('#draft-location').addEventListener('input', (e) => {
      if (state.draft) { state.draft.locationName = e.target.value; renderDraftPreview(); }
    });
    $('#draft-temp').addEventListener('input', (e) => {
      if (state.draft) { state.draft.temperature = e.target.value; renderDraftPreview(); }
    });
    $('#draft-form').addEventListener('submit', async (e) => {
      e.preventDefault();
      if (!state.draft) return;
      const newSpecimen = {
        ...state.draft,
        id: uuid(),
        title: $('#draft-title').value.trim() || `城市声音 №${Stamp.padSerial(state.draft.serial)}`,
        locationName: $('#draft-location').value.trim(),
        temperature: $('#draft-temp').value !== '' ? Number($('#draft-temp').value) : null,
        note: $('#draft-note').value.trim(),
        createdAt: Date.now()
      };
      await DB.put(newSpecimen);
      AudioPlayer.stop();
      SfxEngine.playStamp();
      vibrate([20, 40]);
      state.draft = null;
      $('#draft-stage').classList.add('hidden');
      $('#record-stage').classList.remove('hidden');
      await reloadSpecimens();
      toast('已盖章入册 ✓ 可以在邮册和扭蛋机里重温它');
      switchTab('album');
      openDetailModal(newSpecimen);
    });

    // Album controls
    $('#album-search').addEventListener('input', (e) => {
      state.albumSearch = e.target.value;
      renderAlbum();
    });
    $('#btn-album-fav').addEventListener('click', () => {
      state.albumOnlyFav = !state.albumOnlyFav;
      $('#btn-album-fav').classList.toggle('active', state.albumOnlyFav);
      $('#btn-album-fav').textContent = state.albumOnlyFav ? '♥ 珍藏' : '♡ 珍藏';
      renderAlbum();
    });
    $('#btn-album-sort').addEventListener('click', () => {
      const order = ['desc', 'asc', 'rand'];
      const labels = { desc: '最新 ↓', asc: '最早 ↑', rand: '随机 ↻' };
      const next = order[(order.indexOf(state.albumSort) + 1) % order.length];
      state.albumSort = next;
      $('#btn-album-sort').textContent = labels[next];
      renderAlbum();
    });

    // Map controls
    $('#btn-map-paper').addEventListener('click', () => {
      $('#btn-map-paper').classList.add('active');
      $('#btn-map-street').classList.remove('active');
      mapView.setMode('paper');
    });
    $('#btn-map-street').addEventListener('click', () => {
      $('#btn-map-street').classList.add('active');
      $('#btn-map-paper').classList.remove('active');
      mapView.setMode('street');
    });
    $('#btn-map-zoom-in').addEventListener('click', () => mapView.zoomBy(1));
    $('#btn-map-zoom-out').addEventListener('click', () => mapView.zoomBy(-1));
    $('#btn-map-fit').addEventListener('click', () => mapView.fitBounds());

    // Detail modal
    $('#btn-detail-close').addEventListener('click', closeDetailModal);
    $('#detail-modal').addEventListener('click', (e) => {
      if (e.target === $('#detail-modal')) closeDetailModal();
    });
    $('#btn-detail-play').addEventListener('click', () => {
      if (state.detailSpecimen) togglePlaySpecimen(state.detailSpecimen);
    });
    $('#detail-progress-bar').addEventListener('click', (e) => {
      if (!state.detailSpecimen) return;
      const rect = e.currentTarget.getBoundingClientRect();
      const ratio = (e.clientX - rect.left) / rect.width;
      if (AudioPlayer.activeId !== state.detailSpecimen.id) {
        togglePlaySpecimen(state.detailSpecimen);
      }
      AudioPlayer.seek(ratio);
    });
    $('#btn-detail-fav').addEventListener('click', async () => {
      if (!state.detailSpecimen) return;
      state.detailSpecimen.favorite = !state.detailSpecimen.favorite;
      await DB.put(state.detailSpecimen);
      await reloadSpecimens();
      const updated = getSpecimenById(state.detailSpecimen.id) || state.detailSpecimen;
      openDetailModal(updated);
      toast(updated.favorite ? '已加入珍藏 ♥' : '已取消珍藏');
    });
    $('#btn-detail-export').addEventListener('click', () => {
      if (state.detailSpecimen) openExportModal(state.detailSpecimen);
    });
    $('#btn-detail-locate').addEventListener('click', () => {
      if (!state.detailSpecimen) return;
      const target = state.detailSpecimen;
      closeDetailModal();
      switchTab('map');
      state.mapFilterTag = 'all';
      renderMapFilters();
      renderMapData();
      setTimeout(() => {
        mapView.focusSpecimen(target);
        showMapPreview(target);
      }, 100);
    });
    $('#btn-detail-edit').addEventListener('click', () => {
      if (state.detailSpecimen) openEditModal(state.detailSpecimen);
    });
    $('#btn-detail-delete').addEventListener('click', async () => {
      if (!state.detailSpecimen) return;
      if (!window.confirm(`确定要删除声音标本「${state.detailSpecimen.title}」吗？`)) return;
      if (AudioPlayer.activeId === state.detailSpecimen.id) AudioPlayer.stop();
      await DB.remove(state.detailSpecimen.id);
      if (state.gachaCurrent && state.gachaCurrent.id === state.detailSpecimen.id) {
        state.gachaCurrent = null;
        $('#gacha-result').classList.add('hidden');
      }
      closeDetailModal();
      await reloadSpecimens();
      toast('已删除该标本');
    });

    // Export modal
    $('#btn-export-close').addEventListener('click', () => $('#export-modal').classList.add('hidden'));
    $('#export-modal').addEventListener('click', (e) => {
      if (e.target === $('#export-modal')) $('#export-modal').classList.add('hidden');
    });
    $$('[data-card-style]').forEach((btn) => {
      btn.addEventListener('click', () => {
        $$('[data-card-style]').forEach((b) => b.classList.remove('active'));
        btn.classList.add('active');
        state.exportCardStyle = btn.dataset.cardStyle;
        renderExportPreview();
      });
    });
    $('#btn-export-download').addEventListener('click', downloadExportCard);
    $('#btn-export-share').addEventListener('click', shareExportCard);

    // Edit modal
    $('#btn-edit-close').addEventListener('click', () => $('#edit-modal').classList.add('hidden'));
    $('#edit-modal').addEventListener('click', (e) => {
      if (e.target === $('#edit-modal')) $('#edit-modal').classList.add('hidden');
    });
    $('#edit-form').addEventListener('submit', async (e) => {
      e.preventDefault();
      if (!state.editSpecimen) return;
      const updated = {
        ...state.editSpecimen,
        title: $('#edit-title').value.trim() || state.editSpecimen.title,
        locationName: $('#edit-location').value.trim(),
        temperature: $('#edit-temp').value !== '' ? Number($('#edit-temp').value) : null,
        note: $('#edit-note').value.trim()
      };
      await DB.put(updated);
      $('#edit-modal').classList.add('hidden');
      await reloadSpecimens();
      const fresh = getSpecimenById(updated.id) || updated;
      openDetailModal(fresh);
      if (state.gachaCurrent && state.gachaCurrent.id === fresh.id) {
        state.gachaCurrent = fresh;
        revealGachaStamp(fresh);
      }
      toast('已保存修改 ✓');
    });

    // Settings modal
    $('#btn-settings').addEventListener('click', () => {
      updateStorageSummary();
      $('#settings-modal').classList.remove('hidden');
    });
    $('#btn-settings-close').addEventListener('click', () => $('#settings-modal').classList.add('hidden'));
    $('#settings-modal').addEventListener('click', (e) => {
      if (e.target === $('#settings-modal')) $('#settings-modal').classList.add('hidden');
    });
    $('#opt-sfx').addEventListener('change', (e) => {
      SfxEngine.enabled = e.target.checked;
      localStorage.setItem('soundstamp_sfx', SfxEngine.enabled ? '1' : '0');
      updateSfxIcons();
    });
    $('#opt-vibrate').addEventListener('change', (e) => {
      state.vibrateEnabled = e.target.checked;
      localStorage.setItem('soundstamp_vibrate', state.vibrateEnabled ? '1' : '0');
    });
    $('#btn-seed-demo').addEventListener('click', async () => {
      const n = await seedDemos(true);
      toast(`已补充 ${n} 枚城市示例标本 ✓`);
    });
    $('#btn-clear-demo').addEventListener('click', async () => {
      const n = await DB.clearDemos();
      await reloadSpecimens();
      toast(n > 0 ? `已移除 ${n} 枚示例标本` : '当前没有示例标本');
    });
    $('#btn-clear-all').addEventListener('click', async () => {
      if (!window.confirm('确定清空本地保存的所有录音和声音邮票吗？此操作无法撤销。')) return;
      AudioPlayer.stop();
      await DB.clearAll();
      state.gachaCurrent = null;
      state.mapSelected = null;
      $('#gacha-result').classList.add('hidden');
      $('#map-preview-card').classList.add('hidden');
      await reloadSpecimens();
      toast('已清空全部本地数据');
    });

    // Subscribe to audio player events
    AudioPlayer.onChange(syncPlaybackUI);
  }

  // ===== Initialization =====
  async function init() {
    // Load preferences
    if (localStorage.getItem('soundstamp_sfx') === '0') {
      SfxEngine.enabled = false;
      $('#btn-sfx-toggle .icon-on').classList.add('hidden');
      $('#btn-sfx-toggle .icon-off').classList.remove('hidden');
      $('#opt-sfx').checked = false;
    }
    if (localStorage.getItem('soundstamp_vibrate') === '0') {
      state.vibrateEnabled = false;
      $('#opt-vibrate').checked = false;
    }

    mapView = new window.SoundMapView({
      onSelectSpecimen: (sp) => showMapPreview(sp)
    });

    renderAlbumFilters();
    renderMapFilters();
    bindEvents();
    drawIdleScope();
    updateEnvStrip();

    // Seed starter specimens on first launch so user can play immediately
    const existing = await DB.getAll();
    if (existing.length === 0) {
      toast('正在为你筹备 6 枚城市声音示例标本…', 2600);
      await seedDemos(false);
    } else {
      await reloadSpecimens();
    }

    // Register Service Worker for installable offline PWA
    if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost' || location.hostname === '127.0.0.1')) {
      navigator.serviceWorker.register('./sw.js').catch(() => {});
    }
  }

  document.addEventListener('DOMContentLoaded', init);
})();
