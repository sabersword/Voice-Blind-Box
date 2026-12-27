(function () {
  'use strict';

  const { getPalette, getTag, getWeather } = window.SoundConfig;

  class SoundMapView {
    constructor({ onSelectSpecimen }) {
      this.onSelectSpecimen = onSelectSpecimen;
      this.mode = 'paper'; // 'paper' | 'street'
      this.specimens = [];
      this.selectedId = null;

      // Paper map viewport state
      this.canvas = document.getElementById('paper-map-canvas');
      this.ctx = this.canvas ? this.canvas.getContext('2d') : null;
      this.paperWrap = document.getElementById('paper-map-wrap');
      this.streetWrap = document.getElementById('street-map-wrap');
      this.statusBanner = document.getElementById('street-map-status');
      this.legend = document.getElementById('map-legend');

      this.zoom = 1;
      this.panX = 0;
      this.panY = 0;
      this.dragging = false;
      this.dragMoved = false;
      this.lastX = 0;
      this.lastY = 0;
      this.pinPositions = [];

      // Leaflet state
      this.leafletMap = null;
      this.leafletMarkers = [];
      this.leafletRoute = null;
      this.leafletLoading = false;
      this.leafletFailed = false;

      this.bindPaperInteractions();
      window.addEventListener('resize', () => {
        if (this.mode === 'paper') this.renderPaper();
        else if (this.leafletMap) this.leafletMap.invalidateSize();
      });
    }

    getMappedSpecimens() {
      const withCoords = this.specimens.filter(
        (s) => typeof s.lat === 'number' && typeof s.lng === 'number' && !Number.isNaN(s.lat) && !Number.isNaN(s.lng)
      );
      return withCoords;
    }

    // Also include unlocated specimens arranged gracefully in paper map corner if user has no GPS
    getPaperItems() {
      const located = this.getMappedSpecimens();
      if (located.length > 0) return { items: located, hasRealCoords: true };
      // Fallback: place all specimens in a gentle spiral
      return {
        items: this.specimens.map((s, i) => ({
          ...s,
          _virtual: true,
          lat: 31.22 + Math.sin(i * 1.35) * 0.015 * (1 + i * 0.25),
          lng: 121.45 + Math.cos(i * 1.35) * 0.02 * (1 + i * 0.25)
        })),
        hasRealCoords: false
      };
    }

    setData(specimens, selectedId = null) {
      this.specimens = specimens || [];
      if (selectedId !== null) this.selectedId = selectedId;
      this.updateLegend();
      if (this.mode === 'paper') {
        this.renderPaper();
      } else {
        this.renderStreetMarkers();
      }
    }

    updateLegend() {
      if (!this.legend) return;
      const locatedCount = this.getMappedSpecimens().length;
      const total = this.specimens.length;
      if (total === 0) {
        this.legend.textContent = '暂无符合条件的声音标本';
      } else if (locatedCount === 0) {
        this.legend.textContent = `共 ${total} 枚（尚未标注坐标，按手绘星图排列）`;
      } else {
        this.legend.textContent = `共 ${locatedCount} 枚带坐标标本 · 虚线按时间串联`;
      }
    }

    setMode(mode) {
      this.mode = mode;
      if (mode === 'paper') {
        this.paperWrap.classList.remove('hidden');
        this.streetWrap.classList.add('hidden');
        this.renderPaper();
      } else {
        this.paperWrap.classList.add('hidden');
        this.streetWrap.classList.remove('hidden');
        this.ensureLeaflet().then((ok) => {
          if (ok && this.leafletMap) {
            this.statusBanner.classList.add('hidden');
            setTimeout(() => {
              this.leafletMap.invalidateSize();
              this.renderStreetMarkers();
              this.fitBounds();
            }, 60);
          } else {
            this.statusBanner.textContent = '当前离线或地图瓦片加载失败，可切回「纸感手绘」';
            this.statusBanner.classList.remove('hidden');
          }
        });
      }
    }

    zoomBy(delta) {
      if (this.mode === 'paper') {
        this.zoom = Math.max(0.65, Math.min(3.5, this.zoom * (delta > 0 ? 1.25 : 0.8)));
        this.renderPaper();
      } else if (this.leafletMap) {
        if (delta > 0) this.leafletMap.zoomIn();
        else this.leafletMap.zoomOut();
      }
    }

    fitBounds() {
      if (this.mode === 'paper') {
        this.zoom = 1;
        this.panX = 0;
        this.panY = 0;
        this.renderPaper();
      } else if (this.leafletMap) {
        const items = this.getMappedSpecimens();
        if (items.length === 1) {
          this.leafletMap.setView([items[0].lat, items[0].lng], 14);
        } else if (items.length > 1) {
          const bounds = window.L.latLngBounds(items.map((s) => [s.lat, s.lng]));
          this.leafletMap.fitBounds(bounds.pad(0.28));
        }
      }
    }

    focusSpecimen(specimen) {
      if (!specimen) return;
      this.selectedId = specimen.id;
      if (this.mode === 'paper') {
        this.panX = 0;
        this.panY = 0;
        this.zoom = 1.15;
        this.renderPaper();
      } else if (this.leafletMap && typeof specimen.lat === 'number' && typeof specimen.lng === 'number') {
        this.leafletMap.setView([specimen.lat, specimen.lng], 14, { animate: true });
        this.renderStreetMarkers();
      }
    }

    // ===== Built-in Zero-Dependency Paper Illustrated Map =====
    bindPaperInteractions() {
      if (!this.canvas) return;
      const getPt = (e) => {
        const rect = this.canvas.getBoundingClientRect();
        return {
          x: e.clientX - rect.left,
          y: e.clientY - rect.top
        };
      };

      this.canvas.addEventListener('pointerdown', (e) => {
        this.dragging = true;
        this.dragMoved = false;
        this.lastX = e.clientX;
        this.lastY = e.clientY;
        this.canvas.setPointerCapture(e.pointerId);
      });

      this.canvas.addEventListener('pointermove', (e) => {
        if (!this.dragging) return;
        const dx = e.clientX - this.lastX;
        const dy = e.clientY - this.lastY;
        if (Math.abs(dx) + Math.abs(dy) > 3) this.dragMoved = true;
        this.panX += dx;
        this.panY += dy;
        this.lastX = e.clientX;
        this.lastY = e.clientY;
        this.renderPaper();
      });

      this.canvas.addEventListener('pointerup', (e) => {
        if (!this.dragging) return;
        this.dragging = false;
        if (!this.dragMoved) {
          const pt = getPt(e);
          this.handlePaperTap(pt.x, pt.y);
        }
      });

      this.canvas.addEventListener('wheel', (e) => {
        e.preventDefault();
        this.zoomBy(e.deltaY < 0 ? 1 : -1);
      }, { passive: false });
    }

    handlePaperTap(x, y) {
      let best = null;
      let bestDist = 28;
      for (const p of this.pinPositions) {
        const d = Math.hypot(p.x - x, p.y - y);
        if (d < bestDist) {
          bestDist = d;
          best = p.specimen;
        }
      }
      if (best) {
        this.selectedId = best.id;
        this.renderPaper();
        if (this.onSelectSpecimen) this.onSelectSpecimen(best);
      }
    }

    renderPaper() {
      if (!this.canvas || !this.ctx || !this.paperWrap) return;
      const rect = this.paperWrap.getBoundingClientRect();
      if (rect.width < 10 || rect.height < 10) return;

      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      this.canvas.width = Math.round(rect.width * dpr);
      this.canvas.height = Math.round(rect.height * dpr);
      const W = rect.width;
      const H = rect.height;
      const ctx = this.ctx;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

      // Warm parchment paper background
      const bg = ctx.createRadialGradient(W * 0.5, H * 0.45, 20, W * 0.5, H * 0.5, W * 0.85);
      bg.addColorStop(0, '#F8F3E8');
      bg.addColorStop(1, '#E8DEC9');
      ctx.fillStyle = bg;
      ctx.fillRect(0, 0, W, H);

      ctx.save();
      ctx.translate(W / 2 + this.panX, H / 2 + this.panY);
      ctx.scale(this.zoom, this.zoom);
      ctx.translate(-W / 2, -H / 2);

      // Subtle latitude / longitude grid
      ctx.strokeStyle = 'rgba(130, 114, 94, 0.14)';
      ctx.lineWidth = 1;
      for (let gx = -W; gx < W * 2; gx += 48) {
        ctx.beginPath(); ctx.moveTo(gx, -H); ctx.lineTo(gx, H * 2); ctx.stroke();
      }
      for (let gy = -H; gy < H * 2; gy += 48) {
        ctx.beginPath(); ctx.moveTo(-W, gy); ctx.lineTo(W * 2, gy); ctx.stroke();
      }

      // Artistic hand-drawn river ribbon
      ctx.save();
      ctx.strokeStyle = 'rgba(135, 168, 184, 0.28)';
      ctx.lineWidth = 22;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(-40, H * 0.78);
      ctx.bezierCurveTo(W * 0.3, H * 0.62, W * 0.58, H * 0.84, W + 60, H * 0.36);
      ctx.stroke();
      ctx.strokeStyle = 'rgba(109, 137, 158, 0.22)';
      ctx.lineWidth = 2;
      ctx.setLineDash([8, 6]);
      ctx.stroke();
      ctx.restore();

      // Decorative topographic contour ellipses
      ctx.save();
      ctx.strokeStyle = 'rgba(155, 138, 116, 0.18)';
      ctx.lineWidth = 1.2;
      [
        [W * 0.24, H * 0.30, 74, 48],
        [W * 0.24, H * 0.30, 112, 74],
        [W * 0.78, H * 0.70, 62, 42],
        [W * 0.78, H * 0.70, 96, 66]
      ].forEach(([cx, cy, rx, ry]) => {
        ctx.beginPath();
        ctx.ellipse(cx, cy, rx, ry, -0.3, 0, Math.PI * 2);
        ctx.stroke();
      });
      ctx.restore();

      // Project specimens into canvas coordinates
      const { items } = this.getPaperItems();
      this.pinPositions = [];

      if (items.length > 0) {
        let minLat = Infinity, maxLat = -Infinity;
        let minLng = Infinity, maxLng = -Infinity;
        items.forEach((s) => {
          minLat = Math.min(minLat, s.lat);
          maxLat = Math.max(maxLat, s.lat);
          minLng = Math.min(minLng, s.lng);
          maxLng = Math.max(maxLng, s.lng);
        });
        const padLat = Math.max(0.015, (maxLat - minLat) * 0.25);
        const padLng = Math.max(0.02, (maxLng - minLng) * 0.25);
        const spanLat = (maxLat - minLat) + padLat * 2;
        const spanLng = (maxLng - minLng) + padLng * 2;

        const margin = 52;
        const drawW = Math.max(80, W - margin * 2);
        const drawH = Math.max(80, H - margin * 2);

        const sorted = [...items].sort((a, b) => a.createdAt - b.createdAt);
        const pts = sorted.map((s) => {
          const px = items.length === 1
            ? W / 2
            : margin + ((s.lng - (minLng - padLng)) / spanLng) * drawW;
          const py = items.length === 1
            ? H / 2
            : margin + (1 - (s.lat - (minLat - padLat)) / spanLat) * drawH;
          return { x: px, y: py, specimen: s };
        });

        // Dashed route connecting specimens chronologically
        if (pts.length > 1) {
          ctx.save();
          ctx.strokeStyle = 'rgba(200, 109, 81, 0.52)';
          ctx.lineWidth = 2;
          ctx.setLineDash([6, 6]);
          ctx.beginPath();
          pts.forEach((p, idx) => {
            if (idx === 0) ctx.moveTo(p.x, p.y);
            else ctx.lineTo(p.x, p.y);
          });
          ctx.stroke();
          ctx.restore();
        }

        // Draw pins and record hit-test screen coords
        pts.forEach((p) => {
          const s = p.specimen;
          const pal = getPalette(s.paletteId);
          const tag = getTag(s.tag);
          const isSel = s.id === this.selectedId;
          const r = isSel ? 21 : 16;

          // Selection halo
          if (isSel) {
            ctx.save();
            ctx.fillStyle = pal.primary;
            ctx.globalAlpha = 0.2;
            ctx.beginPath();
            ctx.arc(p.x, p.y, r + 10, 0, Math.PI * 2);
            ctx.fill();
            ctx.restore();
          }

          // Shadow + stamp pin circle
          ctx.save();
          ctx.shadowColor = 'rgba(47, 42, 36, 0.26)';
          ctx.shadowBlur = 8;
          ctx.shadowOffsetY = 3;
          ctx.fillStyle = '#FFFDF8';
          ctx.beginPath();
          ctx.arc(p.x, p.y, r + 2.5, 0, Math.PI * 2);
          ctx.fill();
          ctx.restore();

          ctx.fillStyle = pal.bgEnd;
          ctx.strokeStyle = pal.primary;
          ctx.lineWidth = isSel ? 2.6 : 1.8;
          ctx.beginPath();
          ctx.arc(p.x, p.y, r, 0, Math.PI * 2);
          ctx.fill();
          ctx.stroke();

          ctx.font = `${isSel ? 17 : 14}px "Apple Color Emoji", "Segoe UI Emoji", sans-serif`;
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText(tag.icon, p.x, p.y + 1);

          // Tiny location / title label below pin
          const label = s.locationName ? s.locationName.split('·').pop().trim() : (s.title || '').slice(0, 6);
          if (label) {
            ctx.save();
            ctx.font = `${isSel ? 700 : 500} 10.5px "PingFang SC", "Microsoft YaHei", sans-serif`;
            const tw = ctx.measureText(label).width;
            const bx = p.x - tw / 2 - 5;
            const by = p.y + r + 5;
            ctx.fillStyle = isSel ? '#2F2A24' : 'rgba(255, 253, 248, 0.88)';
            ctx.beginPath();
            ctx.roundRect ? ctx.roundRect(bx, by, tw + 10, 17, 8) : ctx.rect(bx, by, tw + 10, 17);
            ctx.fill();
            ctx.fillStyle = isSel ? '#FFFDF8' : '#4A4239';
            ctx.textAlign = 'center';
            ctx.textBaseline = 'middle';
            ctx.fillText(label, p.x, by + 8.5);
            ctx.restore();
          }

          // Store screen-space position for tap hit-testing
          const sx = (p.x - W / 2) * this.zoom + W / 2 + this.panX;
          const sy = (p.y - H / 2) * this.zoom + H / 2 + this.panY;
          this.pinPositions.push({ x: sx, y: sy, specimen: s });
        });
      }

      ctx.restore();
    }

    // ===== Optional Lazy-Loaded Leaflet Street Map =====
    ensureLeaflet() {
      if (this.leafletMap) return Promise.resolve(true);
      if (this.leafletFailed) return Promise.resolve(false);
      if (this.leafletLoading) return Promise.resolve(false);

      this.leafletLoading = true;
      this.statusBanner.textContent = '正在加载街景地图…';
      this.statusBanner.classList.remove('hidden');

      return new Promise((resolve) => {
        const init = () => {
          try {
            const container = document.getElementById('leaflet-map');
            this.leafletMap = window.L.map(container, {
              zoomControl: false,
              attributionControl: true
            }).setView([31.22, 121.45], 12);

            const tiles = window.L.tileLayer('https://{s}.basemaps.cartocdn.com/rastertiles/voyager/{z}/{x}/{y}{r}.png', {
              maxZoom: 18,
              attribution: '© OpenStreetMap · CARTO'
            });
            tiles.on('tileerror', () => {
              this.statusBanner.textContent = '部分瓦片离线不可用，可切回「纸感手绘」';
              this.statusBanner.classList.remove('hidden');
            });
            tiles.addTo(this.leafletMap);
            this.leafletLoading = false;
            resolve(true);
          } catch (_) {
            this.leafletLoading = false;
            this.leafletFailed = true;
            resolve(false);
          }
        };

        if (window.L) {
          init();
          return;
        }

        const css = document.createElement('link');
        css.rel = 'stylesheet';
        css.href = 'https://unpkg.com/leaflet@1.9.4/dist/leaflet.css';
        document.head.appendChild(css);

        const script = document.createElement('script');
        script.src = 'https://unpkg.com/leaflet@1.9.4/dist/leaflet.js';
        script.onload = init;
        script.onerror = () => {
          this.leafletLoading = false;
          this.leafletFailed = true;
          resolve(false);
        };
        document.head.appendChild(script);
      });
    }

    renderStreetMarkers() {
      if (!this.leafletMap || !window.L) return;
      this.leafletMarkers.forEach((m) => this.leafletMap.removeLayer(m));
      this.leafletMarkers = [];
      if (this.leafletRoute) {
        this.leafletMap.removeLayer(this.leafletRoute);
        this.leafletRoute = null;
      }

      const items = this.getMappedSpecimens().sort((a, b) => a.createdAt - b.createdAt);
      if (items.length > 1) {
        this.leafletRoute = window.L.polyline(
          items.map((s) => [s.lat, s.lng]),
          { color: '#C86D51', weight: 2.2, opacity: 0.6, dashArray: '6,6' }
        ).addTo(this.leafletMap);
      }

      items.forEach((s) => {
        const pal = getPalette(s.paletteId);
        const tag = getTag(s.tag);
        const isSel = s.id === this.selectedId;
        const icon = window.L.divIcon({
          className: '',
          html: `<div class="sound-leaflet-pin" style="background:${pal.bgEnd};border-color:${isSel ? '#2F2A24' : '#FFFDF8'};transform:scale(${isSel ? 1.2 : 1})">${tag.icon}</div>`,
          iconSize: [30, 30],
          iconAnchor: [15, 15]
        });
        const marker = window.L.marker([s.lat, s.lng], { icon })
          .addTo(this.leafletMap)
          .on('click', () => {
            this.selectedId = s.id;
            this.renderStreetMarkers();
            if (this.onSelectSpecimen) this.onSelectSpecimen(s);
          });
        this.leafletMarkers.push(marker);
      });
    }
  }

  window.SoundMapView = SoundMapView;
})();
