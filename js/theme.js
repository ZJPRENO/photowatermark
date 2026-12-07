/**
 * 主题皮肤模块
 * 负责：7 套星期主题的定义与切换、按本地星期自动切换、手动指定与恢复自动、
 *       localStorage 持久化、跨标签页同步、跨零点/唤醒校正。
 * 说明：本模块只操作 <html data-theme> 与主题弹窗 UI，不涉及 Canvas 绘制，
 *       因此换肤不会改变导出图片中的水印颜色。
 */
(function(global) {
  'use strict';

  /* ====== 常量 ====== */

  /** localStorage 存储键（带版本号，便于将来迁移） */
  var STORAGE_KEY = 'pwt.theme.v1';

  /** 主题展示顺序：周一至周日 */
  var THEME_ORDER = ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'];

  /** Date.getDay()（0=周日）到主题 ID 的映射 */
  var DAY_TO_THEME = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'];

  /** 星期中文标签 */
  var WEEK_LABEL = {
    mon: '周一', tue: '周二', wed: '周三', thu: '周四',
    fri: '周五', sat: '周六', sun: '周日'
  };

  /**
   * 主题元数据
   * name：主题名；primary/container/surface：用于弹窗色块预览与 meta theme-color
   * 实际页面配色仍由 style.css 中的 [data-theme] 变量块负责
   */
  var THEMES = {
    mon: { name: '晨雾蓝', primary: '#3369E7', container: '#DAE1FF', surface: '#F7F6FF' },
    tue: { name: '新芽青', primary: '#006A60', container: '#9FF2E5', surface: '#F4FBF8' },
    wed: { name: '暖阳橙', primary: '#8A5100', container: '#FFDDB8', surface: '#FFF8F3' },
    thu: { name: '灵感紫', primary: '#6750A4', container: '#E9DDFF', surface: '#FBF8FF' },
    fri: { name: '晚霞珊瑚', primary: '#A93B5B', container: '#FFD9E2', surface: '#FFF8F8' },
    sat: { name: '青柠绿', primary: '#4C662B', container: '#CDEDA3', surface: '#F9FAEF' },
    sun: { name: '暖沙棕', primary: '#6F4E37', container: '#FFDCC7', surface: '#FFF8F4' }
  };

  /* ====== 模块状态 ====== */

  /** 当前生效模式：'auto' 跟随星期 | 'manual' 手动指定 */
  var mode = 'auto';

  /** 当前生效的主题 ID */
  var currentThemeId = 'mon';

  /** 跨零点定时器句柄 */
  var midnightTimer = null;

  /** 兜底轮询定时器句柄 */
  var intervalTimer = null;

  /** DOM 引用集合 */
  var els = {};

  /* ====== 工具函数 ====== */

  /**
   * 获取指定日期对应的星期主题 ID
   * @param {Date} [date] - 目标日期，默认当前时间
   * @returns {string} 主题 ID（mon..sun）
   */
  function getDayThemeId(date) {
    var d = date || new Date();
    return DAY_TO_THEME[d.getDay()];
  }

  /**
   * 生成 YYYY-MM-DD 格式的本地日期字符串
   * 用于记录手动指定发生的日期，便于将来扩展"仅当天有效"语义
   * @param {Date} date - 目标日期
   * @returns {string} 本地日期字符串
   */
  function formatDateKey(date) {
    var m = String(date.getMonth() + 1).padStart(2, '0');
    var d = String(date.getDate()).padStart(2, '0');
    return date.getFullYear() + '-' + m + '-' + d;
  }

  /* ====== 持久化 ====== */

  /**
   * 读取本地主题设置
   * 对 JSON 解析失败、版本不符、主题 ID 非法等情况统一回退为自动模式
   * @returns {{v: number, mode: string, theme?: string, decidedOn?: string}}
   */
  function readSettings() {
    try {
      var raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return { v: 1, mode: 'auto' };

      var data = JSON.parse(raw);
      if (!data || data.v !== 1) return { v: 1, mode: 'auto' };

      if (data.mode === 'manual' && THEMES[data.theme]) {
        return {
          v: 1,
          mode: 'manual',
          theme: data.theme,
          decidedOn: typeof data.decidedOn === 'string' ? data.decidedOn : ''
        };
      }
      if (data.mode === 'auto') return { v: 1, mode: 'auto' };
    } catch (e) {
      // localStorage 不可用或数据损坏时静默回退
    }
    return { v: 1, mode: 'auto' };
  }

  /**
   * 写入本地主题设置
   * 写入失败（无痕模式、配额满等）时静默降级为仅本页生效
   * @param {object} data - 待写入的设置对象
   */
  function saveSettings(data) {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(data));
    } catch (e) {
      // 忽略写入异常，保证主题切换本身不中断
    }
  }

  /**
   * 按当前模式持久化主题设置
   * 自动模式只记录 auto；手动模式记录当前主题及指定日期
   */
  function persistCurrentSettings() {
    if (mode === 'manual') {
      saveSettings({
        v: 1,
        mode: 'manual',
        theme: currentThemeId,
        decidedOn: formatDateKey(new Date())
      });
    } else {
      saveSettings({ v: 1, mode: 'auto' });
    }
  }

  /* ====== 主题应用与 UI 刷新 ====== */

  /**
   * 应用指定主题
   * @param {string} id - 主题 ID（mon..sun）
   * @param {boolean} persist - 是否写入本地存储（用户操作时为 true，自动校正时为 false）
   */
  function applyTheme(id, persist) {
    if (!THEMES[id]) id = 'mon';

    currentThemeId = id;
    document.documentElement.setAttribute('data-theme', id);

    // 同步浏览器地址栏/系统栏主题色（移动端）
    var meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute('content', THEMES[id].surface);

    if (persist) persistCurrentSettings();
    refreshUI();
  }

  /**
   * 刷新入口按钮、弹窗开关、状态文案与主题卡片的选中态
   */
  function refreshUI() {
    if (!els.entryBtn) return;

    var theme = THEMES[currentThemeId];
    var todayId = getDayThemeId(new Date());

    // Header 入口：色点、名称、自动/手动徽标
    els.entryDot.style.background = theme.primary;
    els.entryLabel.textContent = WEEK_LABEL[currentThemeId] + ' · ' + theme.name;
    els.entryMode.textContent = mode === 'auto' ? '自动' : '手动';
    els.entryMode.classList.toggle('is-manual', mode === 'manual');
    els.entryBtn.setAttribute(
      'aria-label',
      '切换皮肤，当前' + WEEK_LABEL[currentThemeId] + theme.name +
      '，' + (mode === 'auto' ? '自动跟随星期' : '手动指定')
    );

    // 弹窗：自动开关与说明
    els.autoToggle.checked = mode === 'auto';
    els.autoDesc.textContent = mode === 'auto'
      ? '今天是' + WEEK_LABEL[todayId] + '，自动使用' + THEMES[todayId].name
      : '已手动指定，跨天将保持不变';

    // 弹窗：底部状态与"恢复跟随星期"
    els.statusText.textContent = mode === 'auto'
      ? '跟随星期 · 今天是' + WEEK_LABEL[todayId]
      : '已手动指定 · ' + theme.name;
    els.restoreBtn.classList.toggle('hidden', mode !== 'manual');

    // 主题卡片：当前选中态 + 今日标记
    var cards = els.grid.querySelectorAll('.theme-card');
    for (var i = 0; i < cards.length; i++) {
      var card = cards[i];
      var id = card.getAttribute('data-theme-id');
      var isActive = id === currentThemeId;
      card.classList.toggle('active', isActive);
      card.setAttribute('aria-pressed', isActive ? 'true' : 'false');
      card.classList.toggle('is-today', id === todayId);
    }
  }

  /**
   * 生成 7 天主题卡片（只生成一次，后续只切换选中态）
   */
  function renderThemeGrid() {
    var html = '';
    for (var i = 0; i < THEME_ORDER.length; i++) {
      var id = THEME_ORDER[i];
      var t = THEMES[id];
      // 色块：左上 52% 为主色，右下为 surface，右下角点展示 container 色
      html +=
        '<button class="theme-card" type="button" data-theme-id="' + id + '" aria-pressed="false">' +
          '<span class="theme-swatch" style="background: linear-gradient(135deg, ' +
            t.primary + ' 0%, ' + t.primary + ' 52%, ' +
            t.surface + ' 52%, ' + t.surface + ' 100%);">' +
            '<span class="theme-swatch-dot" style="background:' + t.container + '"></span>' +
            '<span class="theme-check">\u2713</span>' +
          '</span>' +
          '<span class="theme-card-meta">' +
            '<span class="theme-card-day">' + WEEK_LABEL[id] + '</span>' +
            '<span class="theme-card-name">' + t.name + '</span>' +
          '</span>' +
        '</button>';
    }
    els.grid.innerHTML = html;
  }

  /* ====== 弹窗交互 ====== */

  /**
   * 打开主题选择弹窗
   */
  function openDialog() {
    els.dialog.classList.remove('hidden');
    els.entryBtn.setAttribute('aria-expanded', 'true');
    refreshUI();
    els.closeBtn.focus();
  }

  /**
   * 关闭主题选择弹窗，并把焦点还给入口按钮
   */
  function closeDialog() {
    els.dialog.classList.add('hidden');
    els.entryBtn.setAttribute('aria-expanded', 'false');
    els.entryBtn.focus();
  }

  /**
   * 手动选择某个主题（会立即退出自动模式）
   * @param {string} id - 主题 ID
   */
  function selectTheme(id) {
    if (!THEMES[id]) return;
    mode = 'manual';
    applyTheme(id, true);
    scheduleMidnightCheck();
  }

  /**
   * 切换自动/手动模式
   * @param {boolean} enabled - true 跟随星期；false 手动指定（保留当前主题）
   */
  function setAutoMode(enabled) {
    if (enabled) {
      mode = 'auto';
      applyTheme(getDayThemeId(new Date()), true);
    } else {
      mode = 'manual';
      persistCurrentSettings();
      refreshUI();
    }
    scheduleMidnightCheck();
  }

  /* ====== 自动切换调度 ====== */

  /**
   * 重新布防跨零点定时器
   * 只有自动模式才需要；手动模式下清除已有定时器
   */
  function scheduleMidnightCheck() {
    if (midnightTimer) {
      clearTimeout(midnightTimer);
      midnightTimer = null;
    }
    if (mode !== 'auto') return;

    var now = new Date();
    // 下一个本地零点后 50ms 触发，避免边界抖动
    var next = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1, 0, 0, 0, 50);
    var delay = next.getTime() - now.getTime();
    if (delay < 1000) delay = 1000;

    midnightTimer = setTimeout(function() {
      midnightTimer = null;
      syncAutoTheme();
    }, delay);
  }

  /**
   * 校正自动主题
   * 被跨零点定时器、页面唤醒、窗口聚焦、pageshow 以及兜底轮询调用。
   * 仅当处于自动模式且当天主题与当前主题不一致时才切换，避免无意义重绘。
   */
  function syncAutoTheme() {
    if (mode === 'auto') {
      var todayId = getDayThemeId(new Date());
      if (todayId !== currentThemeId) applyTheme(todayId, false);
    }
    scheduleMidnightCheck();
  }

  /* ====== 事件绑定 ====== */

  /**
   * 缓存主题模块需要的 DOM 节点
   */
  function cacheDom() {
    els.entryBtn = document.getElementById('themeEntryBtn');
    els.entryDot = document.getElementById('themeEntryDot');
    els.entryLabel = document.getElementById('themeEntryLabel');
    els.entryMode = document.getElementById('themeEntryMode');
    els.dialog = document.getElementById('themeDialog');
    els.closeBtn = document.getElementById('themeDialogClose');
    els.grid = document.getElementById('themeGrid');
    els.autoToggle = document.getElementById('themeAutoToggle');
    els.autoDesc = document.getElementById('themeAutoDesc');
    els.statusText = document.getElementById('themeStatusText');
    els.restoreBtn = document.getElementById('themeRestoreBtn');
    els.useColorBtn = document.getElementById('useThemeColorBtn');
  }

  /**
   * 将当前主题主色写入水印文字颜色
   * 仅响应用户显式点击，主题切换本身不会自动改变水印颜色，
   * 从而保证导出结果始终由用户设置决定。
   */
  function applyThemeColorToWatermark() {
    var colorInput = document.getElementById('textColor');
    var hexInput = document.getElementById('textColorHex');
    if (!colorInput) return;

    var color = THEMES[currentThemeId].primary;
    colorInput.value = color;
    if (hexInput) hexInput.value = color;

    // 触发 input 事件，复用 main.js 中已有的颜色同步与预览刷新逻辑
    colorInput.dispatchEvent(new Event('input', { bubbles: true }));
  }

  /**
   * 绑定主题入口、弹窗、网格选择、自动开关与唤醒校正事件
   */
  function bindUI() {
    els.entryBtn.addEventListener('click', openDialog);
    els.closeBtn.addEventListener('click', closeDialog);

    // 点击遮罩关闭
    els.dialog.addEventListener('click', function(e) {
      if (e.target === els.dialog) closeDialog();
    });

    // ESC 关闭
    document.addEventListener('keydown', function(e) {
      if (e.key === 'Escape' && !els.dialog.classList.contains('hidden')) {
        closeDialog();
      }
    });

    // 事件委托：点击主题卡片 = 手动指定
    els.grid.addEventListener('click', function(e) {
      var card = e.target.closest ? e.target.closest('.theme-card') : null;
      if (card) selectTheme(card.getAttribute('data-theme-id'));
    });

    // 自动跟随开关
    els.autoToggle.addEventListener('change', function() {
      setAutoMode(els.autoToggle.checked);
    });

    // 恢复跟随星期
    els.restoreBtn.addEventListener('click', function() {
      setAutoMode(true);
    });

    // 使用主题色：显式把主题主色写入水印文字颜色
    if (els.useColorBtn) {
      els.useColorBtn.addEventListener('click', applyThemeColorToWatermark);
    }

    // 从后台唤醒/窗口聚焦/bfcache 恢复时校正跨天
    document.addEventListener('visibilitychange', function() {
      if (!document.hidden) syncAutoTheme();
    });
    window.addEventListener('focus', syncAutoTheme);
    window.addEventListener('pageshow', syncAutoTheme);

    // 兜底轮询：处理系统时间被手动修改、后台定时器被节流等情况
    intervalTimer = setInterval(syncAutoTheme, 60000);
  }

  /**
   * 监听其他标签页对主题设置的修改并同步
   * 同步时不再回写存储，避免多标签页之间形成写入循环
   */
  function bindStorageSync() {
    window.addEventListener('storage', function(e) {
      if (e.key !== STORAGE_KEY) return;

      var settings = readSettings();
      mode = settings.mode === 'manual' ? 'manual' : 'auto';

      var id = mode === 'manual' ? settings.theme : getDayThemeId(new Date());
      applyTheme(THEMES[id] ? id : 'mon', false);
      scheduleMidnightCheck();
    });
  }

  /* ====== 初始化 ====== */

  /**
   * 初始化主题模块
   * 顺序：缓存 DOM → 生成卡片 → 读取设置 → 应用主题 → 绑定事件 → 布防定时器
   */
  function init() {
    cacheDom();

    // 页面结构缺失时安全退出，不影响其他功能
    if (!els.entryBtn || !els.dialog || !els.grid) return;

    renderThemeGrid();

    var settings = readSettings();
    mode = settings.mode === 'manual' ? 'manual' : 'auto';

    var id = (mode === 'manual' && THEMES[settings.theme])
      ? settings.theme
      : getDayThemeId(new Date());

    applyTheme(id, false);
    bindUI();
    bindStorageSync();
    scheduleMidnightCheck();
  }

  init();

})(window);
