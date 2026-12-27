(function () {
  'use strict';

  function mapWmoToWeather(code, isDay) {
    if (isDay === 0 && (code === 0 || code === 1)) return 'night';
    if (code === 0 || code === 1) return 'sunny';
    if (code === 2 || code === 3) return 'cloudy';
    if (code === 45 || code === 48) return 'fog';
    if ((code >= 51 && code <= 67) || (code >= 80 && code <= 82) || (code >= 95 && code <= 99)) {
      return 'rain';
    }
    if ((code >= 71 && code <= 77) || code === 85 || code === 86) {
      return 'snow';
    }
    return isDay === 0 ? 'night' : 'cloudy';
  }

  function fetchWithTimeout(url, ms = 6000) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), ms);
    return fetch(url, { signal: controller.signal }).finally(() => clearTimeout(timer));
  }

  function getCurrentPosition(timeoutMs = 7000) {
    return new Promise((resolve, reject) => {
      if (!navigator.geolocation) {
        reject(new Error('浏览器不支持定位'));
        return;
      }
      navigator.geolocation.getCurrentPosition(
        (pos) => resolve({
          lat: Math.round(pos.coords.latitude * 10000) / 10000,
          lng: Math.round(pos.coords.longitude * 10000) / 10000
        }),
        (err) => reject(err),
        {
          enableHighAccuracy: false,
          timeout: timeoutMs,
          maximumAge: 5 * 60 * 1000
        }
      );
    });
  }

  async function fetchWeather(lat, lng) {
    const url = `https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lng}&current=temperature_2m,weather_code,is_day,wind_speed_10m&timezone=auto`;
    const res = await fetchWithTimeout(url, 6000);
    if (!res.ok) throw new Error('天气接口不可用');
    const data = await res.json();
    const cur = data && data.current;
    if (!cur) throw new Error('天气数据为空');
    let weather = mapWmoToWeather(cur.weather_code, cur.is_day);
    if (weather === 'cloudy' && cur.wind_speed_10m >= 22) weather = 'wind';
    return {
      weather,
      temperature: Math.round(cur.temperature_2m * 10) / 10
    };
  }

  async function reverseGeocode(lat, lng) {
    try {
      const url = `https://api.bigdatacloud.net/data/reverse-geocode-client?latitude=${lat}&longitude=${lng}&localityLanguage=zh`;
      const res = await fetchWithTimeout(url, 5000);
      if (!res.ok) return '';
      const data = await res.json();
      const city = (data.city || data.principalSubdivision || '').replace(/市$/, '');
      const district = data.locality && data.locality !== data.city ? data.locality : '';
      if (city && district) return `${city} · ${district}`;
      return city || district || '';
    } catch (_) {
      return '';
    }
  }

  async function detectEnvironment() {
    const result = {
      ok: false,
      lat: null,
      lng: null,
      weather: null,
      temperature: null,
      locationName: '',
      error: ''
    };

    try {
      const pos = await getCurrentPosition();
      result.lat = pos.lat;
      result.lng = pos.lng;
      result.ok = true;

      const [weatherRes, geoRes] = await Promise.allSettled([
        fetchWeather(pos.lat, pos.lng),
        reverseGeocode(pos.lat, pos.lng)
      ]);

      if (weatherRes.status === 'fulfilled') {
        result.weather = weatherRes.value.weather;
        result.temperature = weatherRes.value.temperature;
      }
      if (geoRes.status === 'fulfilled' && geoRes.value) {
        result.locationName = geoRes.value;
      }
    } catch (err) {
      result.error = err && err.code === 1
        ? '未授权定位权限，已切换为手动填写'
        : '离线或定位超时，请手动选择天气与地点';
    }
    return result;
  }

  window.SoundGeo = {
    detectEnvironment,
    mapWmoToWeather
  };
})();
