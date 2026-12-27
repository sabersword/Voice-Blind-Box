(function () {
  'use strict';

  // Curated Morandi stamp color palettes
  const PALETTES = [
    {
      id: 'terracotta',
      name: '陶土暖阳',
      bg: '#F4DFD5',
      bgEnd: '#EBC8B8',
      primary: '#C86D51',
      secondary: '#E29C83',
      ink: '#4A2B21'
    },
    {
      id: 'rainy-slate',
      name: '青灰细雨',
      bg: '#DFE7EC',
      bgEnd: '#C8D6DF',
      primary: '#557389',
      secondary: '#8CA6B9',
      ink: '#243542'
    },
    {
      id: 'moss-sage',
      name: '苔原微风',
      bg: '#E1EAE0',
      bgEnd: '#C9DAC7',
      primary: '#5E7C62',
      secondary: '#8FAA92',
      ink: '#263829'
    },
    {
      id: 'honey-amber',
      name: '琥珀午后',
      bg: '#F4EAD2',
      bgEnd: '#E8D5AC',
      primary: '#B98739',
      secondary: '#D9B16E',
      ink: '#463315'
    },
    {
      id: 'plum-dusk',
      name: '暮色梅子',
      bg: '#EBE0E6',
      bgEnd: '#DAC6D1',
      primary: '#7F596D',
      secondary: '#AB889B',
      ink: '#3A2630'
    },
    {
      id: 'oat-mist',
      name: '燕麦薄雾',
      bg: '#ECE7DC',
      bgEnd: '#DDD5C4',
      primary: '#7D6F5B',
      secondary: '#ACA08E',
      ink: '#363026'
    },
    {
      id: 'indigo-night',
      name: '靛青夜色',
      bg: '#DCE0EB',
      bgEnd: '#C1C8DC',
      primary: '#4E5D84',
      secondary: '#8493B7',
      ink: '#1F263B'
    }
  ];

  const WEATHERS = [
    { id: 'sunny', label: '晴', icon: '☀️' },
    { id: 'cloudy', label: '多云', icon: '⛅' },
    { id: 'rain', label: '雨', icon: '🌧️' },
    { id: 'wind', label: '风', icon: '🍃' },
    { id: 'fog', label: '雾', icon: '🌫️' },
    { id: 'snow', label: '雪', icon: '❄️' },
    { id: 'night', label: '夜', icon: '🌙' }
  ];

  const TAGS = [
    { id: '雨声', icon: '💧' },
    { id: '咖啡', icon: '☕' },
    { id: '地铁', icon: '🚇' },
    { id: '宠物', icon: '🐱' },
    { id: '自然', icon: '🌿' },
    { id: '街头', icon: '🏮' },
    { id: '人声', icon: '💬' },
    { id: '其他', icon: '🎵' }
  ];

  // Authentic starter demo specimen metadata (audio synthesized as real WAV blobs on first run)
  const DEMO_SPECS = [
    {
      key: 'rain',
      title: '午后窗台细雨',
      tag: '雨声',
      weather: 'rain',
      temperature: 17,
      locationName: '上海 · 愚园路',
      lat: 31.2215,
      lng: 121.4308,
      duration: 4.4,
      paletteId: 'rainy-slate',
      note: '雨点轻轻敲在老洋房铁皮雨棚上，咖啡刚好温热。',
      daysAgo: 1
    },
    {
      key: 'coffee',
      title: '街角咖啡机蒸汽',
      tag: '咖啡',
      weather: 'sunny',
      temperature: 21,
      locationName: '上海 · 安福路',
      lat: 31.2134,
      lng: 121.4412,
      duration: 4.0,
      paletteId: 'honey-amber',
      note: '打奶泡的嘶嘶声里夹杂着杯碟轻碰的午后。',
      daysAgo: 3
    },
    {
      key: 'subway',
      title: '末班地铁进站',
      tag: '地铁',
      weather: 'night',
      temperature: 14,
      locationName: '上海 · 人民广场',
      lat: 31.2328,
      lng: 121.4751,
      duration: 4.6,
      paletteId: 'indigo-night',
      note: '空荡荡的站台响起两声提示音，今天终于收工。',
      daysAgo: 5
    },
    {
      key: 'cat',
      title: '阳台橘猫呼噜',
      tag: '宠物',
      weather: 'cloudy',
      temperature: 19,
      locationName: '上海 · 徐汇滨江',
      lat: 31.1825,
      lng: 121.4582,
      duration: 3.8,
      paletteId: 'terracotta',
      note: '晒太阳的橘猫一伸爪子就开了拖拉机引擎。',
      daysAgo: 8
    },
    {
      key: 'wind',
      title: '傍晚林荫风声',
      tag: '自然',
      weather: 'wind',
      temperature: 18,
      locationName: '上海 · 复兴公园',
      lat: 31.2189,
      lng: 121.4692,
      duration: 4.5,
      paletteId: 'moss-sage',
      note: '梧桐叶被风掀动，像是整个街区都在慢慢呼吸。',
      daysAgo: 16
    },
    {
      key: 'chime',
      title: '清晨面包店风铃',
      tag: '街头',
      weather: 'fog',
      temperature: 13,
      locationName: '上海 · 武康路',
      lat: 31.2067,
      lng: 121.4369,
      duration: 3.6,
      paletteId: 'plum-dusk',
      note: '推开门的一瞬间黄油香气扑面而来，铜铃叮当响了三下。',
      daysAgo: 32
    }
  ];

  function getPalette(id) {
    return PALETTES.find((p) => p.id === id) || PALETTES[0];
  }

  function getWeather(id) {
    return WEATHERS.find((w) => w.id === id) || WEATHERS[0];
  }

  function getTag(id) {
    return TAGS.find((t) => t.id === id) || TAGS[TAGS.length - 1];
  }

  window.SoundConfig = {
    PALETTES,
    WEATHERS,
    TAGS,
    DEMO_SPECS,
    getPalette,
    getWeather,
    getTag
  };
})();
