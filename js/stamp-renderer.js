(function () {
  'use strict';

  const { getPalette, getWeather, getTag } = window.SoundConfig;

  function padSerial(n) {
    return String(n || 1).padStart(3, '0');
  }

  function formatShortDate(ts) {
    const d = new Date(ts);
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    return `${y}.${m}.${day}`;
  }

  function formatPostmarkDate(ts) {
    const d = new Date(ts);
    const m = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    return `${m}/${day}`;
  }

  function formatFullTime(ts) {
    const d = new Date(ts);
    const h = String(d.getHours()).padStart(2, '0');
    const min = String(d.getMinutes()).padStart(2, '0');
    return `${formatShortDate(ts)} ${h}:${min}`;
  }

  function escapeHtml(str) {
    return String(str || '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  // Build perforated Sound Stamp HTML element
  function buildStampElement(specimen, { size = 'sm', showPlay = true, isPlaying = false, interactive = true } = {}) {
    const palette = getPalette(specimen.paletteId);
    const weather = getWeather(specimen.weather);
    const tag = getTag(specimen.tag);
    const wave = Array.isArray(specimen.waveform) && specimen.waveform.length
      ? specimen.waveform
      : [0.3, 0.5, 0.8, 0.4, 0.9, 0.6, 0.35, 0.7, 0.45, 0.85, 0.5, 0.3];

    const barsToShow = size === 'lg' ? 34 : 22;
    const sampled = [];
    for (let i = 0; i < barsToShow; i++) {
      const idx = Math.floor((i / barsToShow) * wave.length);
      sampled.push(wave[idx] || 0.3);
    }

    const card = document.createElement('article');
    card.className = `stamp-card${size === 'lg' ? ' stamp-lg' : ''}${isPlaying ? ' playing' : ''}`;
    card.dataset.id = specimen.id || '';

    const barsHtml = sampled
      .map((v, i) => {
        const h = Math.round(18 + v * 78);
        const col = i % 3 === 0 ? palette.secondary : palette.primary;
        const delay = (i * 0.04).toFixed(2);
        return `<span class="wave-bar" style="height:${h}%;background:${col};animation-delay:${delay}s"></span>`;
      })
      .join('');

    const locShort = specimen.locationName ? specimen.locationName.split('·').pop().trim() : '未标地点';
    const tempText = (specimen.temperature !== null && specimen.temperature !== undefined && specimen.temperature !== '')
      ? `${specimen.temperature}°`
      : '';
    const durText = `${(Number(specimen.duration) || 4.0).toFixed(1)}s`;

    card.innerHTML = `
      <div class="stamp-inner">
        <div class="stamp-visual" style="background:linear-gradient(145deg, ${palette.bg} 0%, ${palette.bgEnd} 100%);color:${palette.ink};">
          <div class="stamp-visual-top">
            <span class="stamp-tag-pill">${tag.icon} ${escapeHtml(tag.id)}</span>
            <span>${durText}</span>
          </div>
          <div class="stamp-wave-wrap">${barsHtml}</div>
          ${showPlay ? `<button class="stamp-play-btn${isPlaying ? ' is-playing' : ''}" type="button" data-action="play" aria-label="${isPlaying ? '暂停' : '播放'}">${isPlaying ? '❚❚' : '▶'}</button>` : ''}
        </div>
        <div class="stamp-body">
          ${specimen.favorite ? '<span class="stamp-fav-dot" title="已珍藏">♥</span>' : ''}
          <h3 class="stamp-title">${escapeHtml(specimen.title || '无题声音标本')}${specimen.isDemo ? '<span class="stamp-demo-badge">示例</span>' : ''}</h3>
          <div class="stamp-meta">
            <span>${weather.icon} ${weather.label}${tempText ? ' ' + tempText : ''}</span>
            <span>·</span>
            <span>${escapeHtml(locShort)}</span>
          </div>
          <div class="stamp-postmark" aria-hidden="true">
            <span>№${padSerial(specimen.serial)}</span>
            <span>${formatPostmarkDate(specimen.createdAt || Date.now())}</span>
            <span>拾音</span>
          </div>
        </div>
      </div>
    `;

    if (!interactive) {
      card.style.cursor = 'default';
    }
    return card;
  }

  // ===== High-DPI Export Postcard Canvas Renderer (1080 × 1440) =====
  function roundRect(ctx, x, y, w, h, r) {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
  }

  function wrapText(ctx, text, x, y, maxWidth, lineHeight, maxLines = 3) {
    const chars = Array.from(String(text || ''));
    let line = '';
    let lineCount = 0;
    for (let i = 0; i < chars.length; i++) {
      const test = line + chars[i];
      if (ctx.measureText(test).width > maxWidth && line.length > 0) {
        lineCount++;
        if (lineCount >= maxLines) {
          ctx.fillText(line.slice(0, -1) + '…', x, y);
          return y + lineHeight;
        }
        ctx.fillText(line, x, y);
        line = chars[i];
        y += lineHeight;
      } else {
        line = test;
      }
    }
    if (line) {
      ctx.fillText(line, x, y);
      y += lineHeight;
    }
    return y;
  }

  function drawPerforatedCard(ctx, x, y, w, h, fill, holeColor, step = 42, radius = 11) {
    ctx.save();
    ctx.fillStyle = fill;
    ctx.shadowColor = 'rgba(47, 42, 36, 0.14)';
    ctx.shadowBlur = 32;
    ctx.shadowOffsetY = 16;
    ctx.fillRect(x, y, w, h);
    ctx.restore();

    // Punch scallop holes around perimeter
    ctx.save();
    ctx.fillStyle = holeColor;
    for (let px = x + step / 2; px < x + w; px += step) {
      ctx.beginPath(); ctx.arc(px, y, radius, 0, Math.PI * 2); ctx.fill();
      ctx.beginPath(); ctx.arc(px, y + h, radius, 0, Math.PI * 2); ctx.fill();
    }
    for (let py = y + step / 2; py < y + h; py += step) {
      ctx.beginPath(); ctx.arc(x, py, radius, 0, Math.PI * 2); ctx.fill();
      ctx.beginPath(); ctx.arc(x + w, py, radius, 0, Math.PI * 2); ctx.fill();
    }
    ctx.restore();
  }

  function drawPostmark(ctx, cx, cy, r, serial, dateStr, city, color) {
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(-0.22);
    ctx.strokeStyle = color;
    ctx.fillStyle = color;
    ctx.lineWidth = 4;
    ctx.beginPath(); ctx.arc(0, 0, r, 0, Math.PI * 2); ctx.stroke();

    ctx.lineWidth = 2;
    ctx.setLineDash([7, 5]);
    ctx.beginPath(); ctx.arc(0, 0, r - 12, 0, Math.PI * 2); ctx.stroke();
    ctx.setLineDash([]);

    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = 'bold 20px ui-monospace, Menlo, monospace';
    ctx.fillText(`NO.${padSerial(serial)}`, 0, -26);
    ctx.font = 'bold 28px Georgia, serif';
    ctx.fillText('拾音邮局', 0, 2);
    ctx.font = '19px ui-monospace, Menlo, monospace';
    ctx.fillText(dateStr, 0, 30);

    // wavy cancellation lines to the left
    ctx.lineWidth = 2.5;
    for (let i = -1; i <= 1; i++) {
      ctx.beginPath();
      for (let t = 0; t <= 86; t += 4) {
        const lx = -r - 12 - t;
        const ly = i * 16 + Math.sin(t * 0.12) * 5;
        if (t === 0) ctx.moveTo(lx, ly);
        else ctx.lineTo(lx, ly);
      }
      ctx.stroke();
    }
    ctx.restore();
  }

  function renderExportCard(canvas, specimen, style = 'stamp') {
    const W = 1080;
    const H = 1440;
    canvas.width = W;
    canvas.height = H;
    const ctx = canvas.getContext('2d');
    const palette = getPalette(specimen.paletteId);
    const weather = getWeather(specimen.weather);
    const tag = getTag(specimen.tag);
    const wave = specimen.waveform || [0.3, 0.5, 0.8, 0.45, 0.9, 0.6, 0.4, 0.75];

    const isNight = style === 'night';
    const isPolaroid = style === 'polaroid';

    // Outer desk background
    const bgGrad = ctx.createLinearGradient(0, 0, W, H);
    if (isNight) {
      bgGrad.addColorStop(0, '#1D1C22');
      bgGrad.addColorStop(1, '#2C2A32');
    } else if (isPolaroid) {
      bgGrad.addColorStop(0, palette.bg);
      bgGrad.addColorStop(1, '#EAE2D3');
    } else {
      bgGrad.addColorStop(0, '#EFE8DA');
      bgGrad.addColorStop(1, '#E2D8C6');
    }
    ctx.fillStyle = bgGrad;
    ctx.fillRect(0, 0, W, H);

    // Subtle paper grain dots
    ctx.fillStyle = isNight ? 'rgba(255,255,255,0.03)' : 'rgba(47,42,36,0.03)';
    for (let y = 20; y < H; y += 30) {
      for (let x = 20; x < W; x += 30) {
        if (((x + y) / 30) % 2 === 0) {
          ctx.fillRect(x, y, 2, 2);
        }
      }
    }

    // Outer header label
    ctx.fillStyle = isNight ? 'rgba(244,236,222,0.55)' : 'rgba(47,42,36,0.45)';
    ctx.font = '600 22px ui-monospace, Menlo, monospace';
    ctx.textAlign = 'center';
    ctx.fillText('SOUND POSTCARD · 城市声音标本', W / 2, 86);

    // Main Card
    const cardX = 104;
    const cardY = 128;
    const cardW = W - 208;
    const cardH = isPolaroid ? 1130 : 1140;
    const cardFill = isNight ? '#26242C' : '#FFFDF8';

    if (style === 'stamp') {
      drawPerforatedCard(ctx, cardX, cardY, cardW, cardH, cardFill, '#E9E1D2', 42, 11);
      // Inner dashed frame
      ctx.save();
      ctx.strokeStyle = 'rgba(120,108,92,0.34)';
      ctx.lineWidth = 3;
      ctx.setLineDash([12, 9]);
      ctx.strokeRect(cardX + 38, cardY + 38, cardW - 76, cardH - 76);
      ctx.restore();
    } else {
      ctx.save();
      ctx.fillStyle = cardFill;
      ctx.shadowColor = 'rgba(0,0,0,0.2)';
      ctx.shadowBlur = 42;
      ctx.shadowOffsetY = 18;
      roundRect(ctx, cardX, cardY, cardW, cardH, isPolaroid ? 18 : 28);
      ctx.fill();
      ctx.restore();
    }

    // Artwork / Waveform panel
    const panelX = cardX + (isPolaroid ? 56 : 74);
    const panelY = cardY + (isPolaroid ? 60 : 78);
    const panelW = cardW - (isPolaroid ? 112 : 148);
    const panelH = 540;

    ctx.save();
    roundRect(ctx, panelX, panelY, panelW, panelH, isNight ? 36 : 24);
    ctx.clip();
    const pGrad = ctx.createLinearGradient(panelX, panelY, panelX + panelW, panelY + panelH);
    if (isNight) {
      pGrad.addColorStop(0, '#16151B');
      pGrad.addColorStop(1, '#2D2A38');
    } else {
      pGrad.addColorStop(0, palette.bg);
      pGrad.addColorStop(1, palette.bgEnd);
    }
    ctx.fillStyle = pGrad;
    ctx.fillRect(panelX, panelY, panelW, panelH);

    // Subtle concentric vinyl rings for night mode
    if (isNight) {
      ctx.strokeStyle = 'rgba(255,255,255,0.06)';
      ctx.lineWidth = 2;
      for (let r = 80; r < 400; r += 34) {
        ctx.beginPath();
        ctx.arc(panelX + panelW / 2, panelY + panelH / 2, r, 0, Math.PI * 2);
        ctx.stroke();
      }
    } else {
      // Soft sun circle decoration
      ctx.fillStyle = 'rgba(255, 253, 248, 0.36)';
      ctx.beginPath();
      ctx.arc(panelX + panelW - 110, panelY + 115, 86, 0, Math.PI * 2);
      ctx.fill();
    }

    // Top badges inside panel
    ctx.fillStyle = isNight ? 'rgba(255,253,248,0.14)' : 'rgba(255,253,248,0.72)';
    roundRect(ctx, panelX + 34, panelY + 34, 160, 48, 24);
    ctx.fill();
    ctx.fillStyle = isNight ? '#FFFDF8' : palette.ink;
    ctx.font = '600 24px "PingFang SC", "Microsoft YaHei", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(`${tag.icon} ${tag.id}`, panelX + 114, panelY + 59);

    ctx.textAlign = 'right';
    ctx.font = '600 24px ui-monospace, Menlo, monospace';
    ctx.fillStyle = isNight ? 'rgba(255,253,248,0.72)' : palette.ink;
    ctx.fillText(`${(Number(specimen.duration) || 4.0).toFixed(1)} SEC`, panelX + panelW - 36, panelY + 59);

    // Waveform bars
    const barCount = 34;
    const waveLeft = panelX + 48;
    const waveW = panelW - 96;
    const gap = 8;
    const barW = (waveW - gap * (barCount - 1)) / barCount;
    const midY = panelY + panelH / 2 + 22;
    const maxBarH = 260;

    for (let i = 0; i < barCount; i++) {
      const idx = Math.floor((i / barCount) * wave.length);
      const val = wave[idx] || 0.3;
      const bh = Math.max(24, val * maxBarH);
      const bx = waveLeft + i * (barW + gap);
      const by = midY - bh / 2;
      ctx.fillStyle = isNight
        ? (i % 2 === 0 ? palette.secondary : '#E5B97F')
        : (i % 3 === 0 ? palette.secondary : palette.primary);
      roundRect(ctx, bx, by, barW, bh, barW / 2);
      ctx.fill();
    }
    ctx.restore();

    // Text Info Below Artwork
    const textX = panelX + 4;
    let curY = panelY + panelH + 86;

    ctx.textAlign = 'left';
    ctx.textBaseline = 'alphabetic';
    ctx.fillStyle = isNight ? '#F8F2E7' : '#2F2A24';
    ctx.font = '700 56px "Noto Serif SC", "Songti SC", Georgia, serif';
    ctx.fillText(String(specimen.title || '无题声音标本'), textX, curY);

    curY += 56;
    const tempStr = (specimen.temperature !== null && specimen.temperature !== undefined && specimen.temperature !== '')
      ? ` ${specimen.temperature}°C`
      : '';
    ctx.fillStyle = isNight ? 'rgba(248,242,231,0.68)' : '#766B5D';
    ctx.font = '500 28px "PingFang SC", "Microsoft YaHei", sans-serif';
    ctx.fillText(
      `${weather.icon} ${weather.label}${tempStr}   ·   📍 ${specimen.locationName || '城市某处'}`,
      textX,
      curY
    );

    curY += 52;
    // Mood pill
    if (specimen.moodLabel) {
      ctx.fillStyle = isNight ? 'rgba(255,255,255,0.1)' : palette.bg;
      roundRect(ctx, textX, curY - 30, 320, 48, 24);
      ctx.fill();
      ctx.fillStyle = isNight ? palette.secondary : palette.ink;
      ctx.font = '600 23px "PingFang SC", "Microsoft YaHei", sans-serif';
      ctx.fillText(`✦ ${specimen.moodLabel}`, textX + 24, curY + 2);
      curY += 66;
    }

    // Divider
    ctx.save();
    ctx.strokeStyle = isNight ? 'rgba(255,255,255,0.14)' : 'rgba(120,108,92,0.28)';
    ctx.lineWidth = 2;
    ctx.setLineDash([8, 8]);
    ctx.beginPath();
    ctx.moveTo(textX, curY);
    ctx.lineTo(panelX + panelW, curY);
    ctx.stroke();
    ctx.restore();

    curY += 52;
    ctx.fillStyle = isNight ? 'rgba(248,242,231,0.82)' : '#4A4239';
    ctx.font = '400 29px "PingFang SC", "Microsoft YaHei", sans-serif';
    const noteText = specimen.note || '将这一刻的空气振动，盖章封存为一枚声音邮票。';
    wrapText(ctx, noteText, textX, curY, panelW - 210, 46, 3);

    // Date & Serial bottom left
    ctx.fillStyle = isNight ? 'rgba(248,242,231,0.5)' : '#8E8170';
    ctx.font = '500 22px ui-monospace, Menlo, monospace';
    ctx.fillText(formatFullTime(specimen.createdAt || Date.now()), textX, cardY + cardH - 76);

    // Ink Postmark Stamp bottom right
    drawPostmark(
      ctx,
      panelX + panelW - 92,
      cardY + cardH - 132,
      78,
      specimen.serial,
      formatShortDate(specimen.createdAt || Date.now()),
      specimen.locationName,
      isNight ? 'rgba(229, 185, 127, 0.65)' : 'rgba(168, 85, 59, 0.62)'
    );

    // Outer Footer
    ctx.textAlign = 'center';
    ctx.fillStyle = isNight ? 'rgba(244,236,222,0.45)' : 'rgba(47,42,36,0.45)';
    ctx.font = '500 22px "Noto Serif SC", Georgia, serif';
    ctx.fillText('拾音邮局  ·  声音扭蛋机与城市标本馆', W / 2, H - 72);
  }

  window.SoundStamp = {
    padSerial,
    formatShortDate,
    formatFullTime,
    escapeHtml,
    buildStampElement,
    renderExportCard
  };
})();
