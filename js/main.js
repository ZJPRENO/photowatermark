/**
 * 主逻辑入口
 * 负责：图片上传管理、设置面板交互、实时预览触发、导出按钮处理
 * 协调 Watermark 和 Export 模块
 */
(function() {
  'use strict';

  // ====== 全局状态 ======

  /**
   * 图片列表：[{ file: File, name: string, image: HTMLImageElement }]
   */
  const state = {
    images: [],
    selectedIndex: -1,
    logoImage: null,        // Logo HTMLImageElement
    logoFileName: '',
    watermarkCfg: {
      text: '© 2025',
      fontFamily: 'Arial, sans-serif',
      fontSize: 40,
      textColor: '#ffffff',
      fontWeight: 'bold',
      logoImage: null,
      logoSizePercent: 15,
      mode: 'single',
      position: 'center',
      padding: 30,
      tileSpacing: 80,
      opacity: 0.5,
      rotation: 0,
      useTextWatermark: true,
      useLogoWatermark: false,
    },
    outputFormat: 'image/jpeg',
    quality: 90,
  };

  /**
   * 导入互斥标记：读取图片期间为 true
   * 用于拦住在导入未结束时再次选文件/文件夹/拖拽，避免两次导入穿插导致进度错乱
   */
  let isImporting = false;

  /**
   * 导入批次令牌：每次导入自增
   * 用于"中途取消"场景（如导入时点清空），令牌变化即中止当前批次的后续读取
   */
  let importRunId = 0;

  // ====== DOM 引用 ======

  const $ = function(id) { return document.getElementById(id); };

  // 图片管理
  const uploadArea = $('uploadArea');
  const fileInput = $('fileInput');
  const folderInput = $('folderInput');
  const selectFilesBtn = $('selectFilesBtn');
  const clearAllBtn = $('clearAllBtn');
  const imageThumbs = $('imageThumbs');
  const imageCount = $('imageCount');

  // 导入进度弹窗
  const importProgressModal = $('importProgressModal');
  const importProgressText = $('importProgressText');
  const importProgressBar = $('importProgressBar');
  const importProgressFill = $('importProgressFill');
  const importProgressOkBtn = $('importProgressOkBtn');

  // 选择期的加载弹窗（等待系统对话框 / Chrome 枚举文件）
  const importLoadingModal = $('importLoadingModal');
  const importLoadingText = $('importLoadingText');
  const importLoadingCancel = $('importLoadingCancel');

  // Canvas 预览
  const previewArea = $('previewArea');
  const previewCanvasWrapper = $('previewCanvasWrapper');
  const previewCanvas = $('previewCanvas');
  const previewEmptyState = $('previewEmptyState');
  const previewDropOverlay = $('previewDropOverlay');
  const previewFilename = $('previewFilename');
  const previewSelectBtn = $('previewSelectBtn');
  const previewFolderBtn = $('previewFolderBtn');
  const previewZoomBtn = $('previewZoomBtn');

  // 放大预览弹窗
  const zoomModal = $('zoomModal');
  const zoomModalClose = $('zoomModalClose');
  const zoomModalTitle = $('zoomModalTitle');
  const zoomCanvas = $('zoomCanvas');
  // 放大预览的缩放控件（缩小 / 比例复位 / 放大）
  const zoomModalBody = $('zoomModalBody');
  const zoomOutBtn = $('zoomOutBtn');
  const zoomInBtn = $('zoomInBtn');
  const zoomResetBtn = $('zoomResetBtn');

  // 侧边栏
  const emptyListTip = $('emptyListTip');

  // Logo 上传
  const logoUploadArea = $('logoUploadArea');
  const logoInput = $('logoInput');
  const logoPreview = $('logoPreview');
  const logoPlaceholder = $('logoPlaceholder');
  const logoSettingsGroup = $('logoSettingsGroup');

  // 文字设置
  const textContent = $('textContent');
  const fontFamily = $('fontFamily');
  const fontSize = $('fontSize');
  const fontSizeValue = $('fontSizeValue');
  const textColor = $('textColor');
  const textColorHex = $('textColorHex');
  const fontWeight = $('fontWeight');

  // 显示位置设置
  const opacity = $('opacity');
  const opacityValue = $('opacityValue');
  const rotation = $('rotation');
  const rotationValue = $('rotationValue');
  const padding = $('padding');
  const paddingValue = $('paddingValue');
  const tileSpacing = $('tileSpacing');
  const tileSpacingValue = $('tileSpacingValue');
  const logoSize = $('logoSize');
  const logoSizeValue = $('logoSizeValue');

  // 布局分组
  const positionGroup = $('positionGroup');
  const paddingGroup = $('paddingGroup');
  const tileSpacingGroup = $('tileSpacingGroup');

  // 导出
  const outputFormat = $('outputFormat');
  const qualityGroup = $('qualityGroup');
  const quality = $('quality');
  const qualityValue = $('qualityValue');

  const downloadSingleBtn = $('downloadSingleBtn');
  const downloadBatchBtn = $('downloadBatchBtn');

  // 进度弹窗 + Toast
  const progressModal = $('progressModal');
  const progressText = $('progressText');
  const progressFill = $('progressFill');
  const toast = $('toast');

  // ====== 工具函数 ======

  /**
   * 显示 Toast 提示
   * @param {string} message - 提示内容
   * @param {number} duration - 显示时长（毫秒）
   */
  function showToast(message, duration) {
    toast.textContent = message;
    toast.classList.remove('hidden');
    setTimeout(function() { toast.classList.add('hidden'); }, duration || 2000);
  }

  /**
   * 显示进度弹窗
   */
  function showProgress(text) {
    progressText.textContent = text || '处理中...';
    progressFill.style.width = '0%';
    progressModal.classList.remove('hidden');
  }

  /**
   * 更新进度值
   */
  function updateProgress(percent, text) {
    progressFill.style.width = percent + '%';
    if (text) progressText.textContent = text;
  }

  /**
   * 隐藏进度弹窗
   */
  function hideProgress() {
    progressModal.classList.add('hidden');
  }

  /**
   * 将 File 对象加载为 HTMLImageElement
   * @param {File} file - 文件对象
   * @returns {Promise<HTMLImageElement>}
   */
  function fileToImage(file) {
    return new Promise(function(resolve, reject) {
      const reader = new FileReader();
      reader.onload = function(e) {
        const img = new Image();
        img.onload = function() { resolve(img); };
        img.onerror = function() { reject(new Error('图片加载失败: ' + file.name)); };
        img.src = e.target.result;
      };
      reader.onerror = function() { reject(new Error('文件读取失败')); };
      reader.readAsDataURL(file);
    });
  }

  /**
   * 刷新水印配置（从所有 UI 控件读取最新值）
   */
  function refreshConfigFromUI() {
    state.watermarkCfg.text = textContent.value;
    state.watermarkCfg.fontFamily = fontFamily.value;
    state.watermarkCfg.fontSize = parseInt(fontSize.value) || 40;
    state.watermarkCfg.textColor = textColor.value;
    state.watermarkCfg.fontWeight = fontWeight.value;
    state.watermarkCfg.logoImage = state.logoImage;
    state.watermarkCfg.logoSizePercent = parseInt(logoSize.value) || 15;
    state.watermarkCfg.mode = getRadioValue('watermarkMode');
    state.watermarkCfg.position = getActivePosBtn();
    state.watermarkCfg.padding = parseInt(padding.value);
    state.watermarkCfg.tileSpacing = parseInt(tileSpacing.value) || 80;
    state.watermarkCfg.opacity = parseInt(opacity.value) / 100;
    state.watermarkCfg.rotation = parseInt(rotation.value) || 0;
    state.watermarkCfg.useTextWatermark = true; // 文字水印默认启用
    state.watermarkCfg.useLogoWatermark = !!state.logoImage;
  }

  /**
   * 获取单选按钮组当前选中的值
   */
  function getRadioValue(name) {
    const radios = document.querySelectorAll('input[name="' + name + '"]');
    for (let i = 0; i < radios.length; i++) {
      if (radios[i].checked) return radios[i].value;
    }
    return null;
  }

  /**
   * 获取当前激活的位置按钮值
   */
  function getActivePosBtn() {
    const active = document.querySelector('.pos-btn.active');
    return active ? active.dataset.pos : 'center';
  }

  // ====== 预览更新 ======

  /**
   * 触发实时预览更新
   * 刷新配置 → 渲染到 Canvas
   */
  function updatePreview() {
    refreshConfigFromUI();

    if (state.selectedIndex >= 0 && state.images[state.selectedIndex]) {
      const current = state.images[state.selectedIndex];
      previewCanvas.classList.add('visible');
      previewEmptyState.classList.add('hidden');
      previewZoomBtn.disabled = false;
      window.Watermark.renderPreview(previewCanvas, current.image, state.watermarkCfg);
    } else {
      // 无选中图片时显示空状态（可拖拽上传）
      previewCanvas.classList.remove('visible');
      previewEmptyState.classList.remove('hidden');
      previewZoomBtn.disabled = true;
    }
  }

  // ====== 导入进度 ======

  /**
   * 读取图片的基础分片大小（文件较少时按此让出主线程）
   * 取值依据：单张图片读取本身是异步 FileReader，6 张一组既能明显降低单次阻塞，
   * 又不会因让出过于频繁（大量 setTimeout）拖慢几十张级别的小批量导入
   */
  const IMPORT_CHUNK_SIZE = 6;

  /**
   * 期望的进度刷新/让出主线程次数上限
   * 超大批量（如上万个文件）时把分片自动放大，使让出次数稳定在 200 次上下，
   * 避免 3 万个文件时产生 5000 次 setTimeout 让出，反而把导入拖慢
   */
  const IMPORT_PROGRESS_STEPS = 200;

  /**
   * 显示导入进度弹窗并重置为初始状态
   * 弹窗打开期间底部按钮为禁用的"导入中…"，此时不允许通过遮罩/ESC 关闭
   * @param {number} total - 本次待读取的图片总数
   */
  function showImportProgress(total) {
    importProgressText.textContent = '正在读取 0 / ' + total + '（0%）';
    importProgressFill.style.width = '0%';
    importProgressBar.setAttribute('aria-valuenow', '0');
    setImportProgressDone(false);
    importProgressModal.classList.remove('hidden');
  }

  /**
   * 更新导入进度文案与进度条
   * @param {number} processed - 已读取数量
   * @param {number} total - 本次待读取的图片总数
   */
  function updateImportProgress(processed, total) {
    const percent = total > 0 ? Math.round(processed / total * 100) : 0;
    importProgressText.textContent = '正在读取 ' + processed + ' / ' + total + '（' + percent + '%）';
    importProgressFill.style.width = percent + '%';
    importProgressBar.setAttribute('aria-valuenow', String(percent));
  }

  /**
   * 切换导入弹窗底部按钮的状态
   * @param {boolean} done - true 表示导入已结束：按钮可用且文案为"确认"；false 表示导入中
   */
  function setImportProgressDone(done) {
    importProgressOkBtn.disabled = !done;
    importProgressOkBtn.textContent = done ? '确认' : '导入中…';
  }

  /**
   * 导入结束（成功、部分失败或异常）时调用
   * 不自动关闭弹窗，只把按钮切为可点击的"确认"，由用户主动关闭
   */
  function finishImportProgress() {
    setImportProgressDone(true);
  }

  /**
   * 关闭导入进度弹窗
   * 仅供"确认"按钮、遮罩点击、ESC 在导入结束后调用
   */
  function hideImportProgress() {
    importProgressModal.classList.add('hidden');
  }

  /**
   * 判断当前是否允许关闭导入弹窗
   * 弹窗未显示，或导入仍在进行中，都不允许关闭
   * @returns {boolean} true 表示可以关闭
   */
  function canCloseImportProgress() {
    return !importProgressModal.classList.contains('hidden') && !isImporting;
  }

  /**
   * 让出主线程，等待浏览器完成一次重绘与事件处理
   * 分批读取时调用，避免文件较多时界面冻结、按钮无响应
   * @returns {Promise<void>} 下一轮宏任务时 resolve
   */
  function yieldToMain() {
    return new Promise(function(resolve) {
      setTimeout(resolve, 0);
    });
  }

  // ====== 选择期的内联等待态 ======
  /*
    根因备注（勿改回异步 click）：
    Chrome 对文件选择框做了"用户激活（user activation）"校验。实测在无用户激活的上下文中
    调用 input.click() 不会弹出对话框、也不抛异常，页面会永久停在加载态。
    因此 input.click() 必须与入口按钮的点击处理在**同一个任务**里同步执行，
    绝不能包进 requestAnimationFrame / setTimeout 等异步链路（上一版就是这样导致回归）。
    另外叠加三层兜底，确保任何失败路径都能回到初始态：
    1) try/catch 捕获 click 抛错 → 立即复位；
    2) 看门狗：click 后 1.5s 内既没有 blur/focus/可见性变化（对话框出现的信号）也没有 change
       → 判定选择框未打开，强制复位并提示重试；
    3) 加载弹窗的「取消」按钮 + 遮罩 + ESC 都可取消，不依赖 change 事件一定会来。

    选择期用居中加载弹窗（遮罩 + spinner + 文案 + 取消）。注意系统目录框与
    Chrome"将 N 个文件上传到此网站？"气泡期间页面被挂起无法重绘，此时弹窗虽被遮住，
    但返回页面后会继续显示"正在读取文件列表，请稍候…"，change 到达后才切换到进度弹窗。
  */

  /** 选中文件数超过该值时给出"可能需要较长时间"的软提示（不阻断导入，便于调整） */
  const LARGE_IMPORT_WARN_COUNT = 500;

  /** 选择框未打开的兜底判定时长（毫秒）：这段时间内无任何对话框信号即强制复位 */
  const PICKER_OPEN_WATCHDOG = 1500;

  /** 对话框返回后等待 change 的探测时长（毫秒）：超时且无 change 视为用户取消 */
  const PICK_CANCEL_PROBE = 700;

  /** 是否正在等待系统对话框返回或文件枚举完成 */
  let isPickingFiles = false;

  /** 本次选择是否已收到 change 事件（focus 阶段判断用） */
  let pickChangeReceived = false;

  /** 是否观察到"对话框已出现"的信号（blur / focus / 页面可见性变化 / change） */
  let pickerDialogSeen = false;

  /** 选择框看门狗定时器句柄 */
  let pickerOpenTimer = null;

  /** 对话框返回后等待 change 的探测定时器句柄 */
  let pickCancelProbeTimer = null;

  /**
   * 显示选择期加载弹窗并重置文案
   * 弹窗内的「取消」按钮常驻：原生对话框期间虽点不到，但返回页面后立即可用
   * @param {string} text - 初始文案
   */
  function showPickerLoading(text) {
    if (importLoadingText) importLoadingText.textContent = text || '等待选择文件…';
    if (importLoadingModal) importLoadingModal.classList.remove('hidden');
  }

  /**
   * 更新选择期加载弹窗的文案（如切换到"正在读取文件列表，请稍候…"）
   * @param {string} text - 新文案
   */
  function updatePickerLoadingText(text) {
    if (importLoadingText) importLoadingText.textContent = text;
  }

  /**
   * 关闭选择期加载弹窗
   * 只在 change 到达、用户取消或异常复位时调用，不做超时自动关闭
   */
  function hidePickerLoading() {
    if (importLoadingModal) importLoadingModal.classList.add('hidden');
  }

  /**
   * 复位选择期状态：清理看门狗与取消探测、关闭加载弹窗
   * 成功/取消/异常/看门狗超时都走这里，确保不会永久卡在加载态
   */
  function resetPickerState() {
    if (pickerOpenTimer) {
      clearTimeout(pickerOpenTimer);
      pickerOpenTimer = null;
    }
    if (pickCancelProbeTimer) {
      clearTimeout(pickCancelProbeTimer);
      pickCancelProbeTimer = null;
    }
    isPickingFiles = false;
    pickChangeReceived = false;
    pickerDialogSeen = false;
    hidePickerLoading();
  }

  /**
   * 用户主动取消等待（弹窗「取消」按钮 / 点遮罩 / 按 ESC / input 的 cancel 事件）
   * 取消后不弹任何汇总提示，界面恢复原状；若 change 迟到返回仍会照常导入
   */
  function cancelPickerLoading() {
    resetPickerState();
  }

  /**
   * 在用户手势内同步打开系统选择框
   * 关键：input.click() 必须与点击事件在同一个任务内同步执行（用户激活校验），
   * 放进 rAF/setTimeout 会被 Chrome 静默拒绝并导致永久卡住
   * @param {HTMLInputElement} input - 文件或目录输入框
   * @returns {boolean} 是否成功触发（浏览器拒绝时 click() 本身不抛错，这里只兜同步异常）
   */
  function clickInputInGesture(input) {
    try {
      input.click();
      return true;
    } catch (err) {
      console.error(err);
      return false;
    }
  }

  /**
   * 打开系统选择框，并按入口决定是否显示选择期加载弹窗
   * 选择图片文件/拖拽通常只有一两张图，不打扰用户；只有选择文件夹才显示等待弹窗
   * @param {HTMLInputElement} input - 文件或目录输入框
   * @param {boolean} useLoading - true 显示居中加载弹窗并启用看门狗（目录选择）
   */
  function openPickerWithLoading(input, useLoading) {
    if (!input) return;

    // 文件选择：直接打开对话框，不进入任何等待态，change 到达后正常走导入
    if (!useLoading) {
      clickInputInGesture(input);
      return;
    }

    if (isPickingFiles) return;

    isPickingFiles = true;
    pickChangeReceived = false;
    pickerDialogSeen = false;
    showPickerLoading('等待选择文件…');

    // 同步触发：保留本次点击带来的用户激活，避免浏览器拒绝打开文件选择框
    if (!clickInputInGesture(input)) {
      resetPickerState();
      showToast('未能打开系统选择框，请重试');
      return;
    }

    // 兜底看门狗：若浏览器静默拒绝（无 blur/focus/change 任何信号），1.5s 后强制复位
    if (pickerOpenTimer) clearTimeout(pickerOpenTimer);
    pickerOpenTimer = setTimeout(function() {
      pickerOpenTimer = null;
      if (!isPickingFiles || pickChangeReceived || pickerDialogSeen) return;
      resetPickerState();
      showToast('未能打开系统选择框，请重试');
    }, PICKER_OPEN_WATCHDOG);
  }

  /**
   * 系统对话框返回后的处理（window focus / visibilitychange 调用）
   * 切文案后启动短延时探测：700ms 内既没有 change 也没有 cancel 事件，
   * 视为用户已取消选择，自动复位并关闭弹窗（不需要用户手动点「取消」）
   */
  function handlePickerFocusBack() {
    if (!isPickingFiles || pickChangeReceived) return;

    pickerDialogSeen = true;
    updatePickerLoadingText('正在读取文件列表，请稍候…');

    if (pickCancelProbeTimer) clearTimeout(pickCancelProbeTimer);
    pickCancelProbeTimer = setTimeout(function() {
      pickCancelProbeTimer = null;
      if (!isPickingFiles || pickChangeReceived) return;
      resetPickerState();
    }, PICK_CANCEL_PROBE);
  }

  /**
   * 把文件数量转成便于速读的中文描述
   * 1 万以上按"X 万多个文件"展示，避免提示里出现 36812 这类难读的长数字
   * @param {number} count - 文件数量
   * @returns {string} 数量描述
   */
  function formatFileCount(count) {
    if (count >= 10000) return Math.floor(count / 10000) + ' 万多个文件';
    return count + ' 个文件';
  }

  /**
   * 给数量加千分位，便于阅读上万级的数字
   * @param {number} value - 数量
   * @returns {string} 带千分位的字符串（如 36384 → 36,384）
   */
  function formatCount(value) {
    return Number(value || 0).toLocaleString('zh-CN');
  }

  /**
   * 统一处理"选择文件/选择文件夹"对话框返回
   * 关闭加载态 → 大数量软提示（不阻断）→ 交给 addImages 做格式筛选与逐张读取
   * @param {FileList} files - change 事件返回的文件列表
   * @param {HTMLInputElement} input - 触发事件的输入框，用于重置选择
   */
  function handlePickedFiles(files, input) {
    // 先复位加载态与看门狗，再标记本次已收到结果（顺序不可颠倒）
    resetPickerState();
    pickChangeReceived = true;

    const count = files ? files.length : 0;

    // 用户取消：部分浏览器取消后仍会派发一次空 change
    if (count === 0) {
      if (input) input.value = '';
      return;
    }

    // 大数量软提示：只提醒耗时，不拦截、不改变列表，导入照常进行
    if (count > LARGE_IMPORT_WARN_COUNT) {
      showToast('共 ' + formatFileCount(count) + '，导入可能需要较长时间', 3500);
    }

    // 先复制再重置 value：直接清空 input 会让 FileList 失效，后续读取拿不到文件
    const picked = Array.from(files);
    if (input) input.value = '';
    addImages(picked);
  }

  // ====== 图片格式筛选 ======

  /**
   * 受支持的图片扩展名白名单（统一小写，不含点）
   * 与界面提示保持一致：PNG、JPG/JPEG、WebP、GIF、BMP
   */
  const SUPPORTED_IMAGE_EXTENSIONS = ['png', 'jpg', 'jpeg', 'webp', 'gif', 'bmp'];

  /**
   * 受支持的图片 MIME 白名单（统一小写）
   * 用于扩展名缺失或扩展名不可信时兜底判断，兼容 jpg/pjpeg 等历史 MIME
   */
  const SUPPORTED_IMAGE_MIMES = [
    'image/png', 'image/jpeg', 'image/jpg', 'image/pjpeg',
    'image/webp', 'image/gif', 'image/bmp', 'image/x-ms-bmp'
  ];

  /**
   * 从文件名中提取小写扩展名
   * @param {string} name - 文件名
   * @returns {string} 不含点的扩展名，无扩展名或形如 .gitignore 时返回空串
   */
  function getFileExtension(name) {
    const fileName = String(name || '');
    const dot = fileName.lastIndexOf('.');
    if (dot <= 0 || dot === fileName.length - 1) return '';
    return fileName.slice(dot + 1).toLowerCase();
  }

  /**
   * 判断文件是否为受支持的图片（选文件与选文件夹共用）
   * 规则：扩展名 + MIME 双重判断
   * 1) MIME 明确不是 image/*（如 text/plain、application/pdf）时直接判否，避免仅凭扩展名误收；
   * 2) MIME 为空（目录导入、系统未注册类型等）时退回扩展名判断；
   * 3) 扩展名或 MIME 任一命中白名单即通过，扩展名不区分大小写。
   * @param {File} file - 待判断的文件对象
   * @returns {boolean} true 表示支持进入读取/预览流程
   */
  function isSupportedImageFile(file) {
    if (!file) return false;

    const mime = String(file.type || '').toLowerCase();
    if (mime && mime.indexOf('image/') !== 0) return false;

    const ext = getFileExtension(file.name);
    if (SUPPORTED_IMAGE_EXTENSIONS.indexOf(ext) !== -1) return true;
    return SUPPORTED_IMAGE_MIMES.indexOf(mime) !== -1;
  }

  // ====== 图片管理 ======

  /**
   * 添加图片到列表
   * 先按受支持格式筛选，仅图片进入读取/预览流程，非图片不触发 FileReader；
   * 筛选与加载结果各汇总一次提示，避免逐条弹 Toast。
   * @param {Array<File>} files - File 对象数组（选文件、选文件夹、拖拽共用）
   */
  async function addImages(files) {
    if (!files || files.length === 0) return;

    // 导入互斥：上一批还没读完时忽略新的一次触发，避免进度条与列表状态错乱
    if (isImporting) {
      showToast('正在导入图片，请稍候');
      return;
    }

    // 读取前先做格式筛选：非图片文件直接丢弃，不进入 FileReader / 预览流程
    const imageFiles = [];
    let ignoredCount = 0;
    Array.from(files).forEach(function(f) {
      if (isSupportedImageFile(f)) {
        imageFiles.push(f);
      } else {
        ignoredCount++;
      }
    });

    // 一个可用图片都没有：按需求直接提示重新选择
    if (imageFiles.length === 0) {
      showToast('请选择图片文件');
      return;
    }

    isImporting = true;
    const runId = ++importRunId;
    showImportProgress(imageFiles.length);

    // 动态分片：文件越多分片越大，让出主线程的次数稳定在 200 次上下，
    // 既保证超大数量下界面不冻结，也不会因让出过于频繁拖慢整体读取
    const chunkSize = Math.max(
      IMPORT_CHUNK_SIZE,
      Math.ceil(imageFiles.length / IMPORT_PROGRESS_STEPS)
    );

    let failedCount = 0;
    let aborted = false;
    try {
      for (let i = 0; i < imageFiles.length; i++) {
        // 批次令牌变化说明已被"清空"等操作取消，立即停止后续读取
        if (runId !== importRunId) {
          aborted = true;
          break;
        }

        try {
          const file = imageFiles[i];
          const image = await fileToImage(file);
          // 读取是异步的，完成后再校验一次令牌，避免取消后仍把这一张塞进列表
          if (runId !== importRunId) {
            aborted = true;
            break;
          }
          state.images.push({
            file: file,
            name: file.name,
            image: image,
          });
        } catch (err) {
          console.error(err);
          failedCount++;
        }

        updateImportProgress(i + 1, imageFiles.length);

        // 每处理 chunkSize 张就让出主线程，保持界面可滚动、按钮可点击
        if ((i + 1) % chunkSize === 0) await yieldToMain();
      }
    } finally {
      // 无论正常结束还是中途异常：先解除导入互斥，再把弹窗切到可关闭状态
      // 顺序保证"确认"按钮、遮罩、ESC 在结束后立即可用
      isImporting = false;
      finishImportProgress();
    }

    // 已被取消：列表由触发取消的操作用户自己维护，这里不再汇总提示或重绘
    if (aborted) return;

    const importedCount = imageFiles.length - failedCount;

    // 汇总提示：同时给出成功导入的图片数与非图片忽略数，有加载失败再追加；
    // 全部成功且无非图片文件时保持静默，避免制造噪音
    if (ignoredCount > 0 || failedCount > 0) {
      const tips = ['已导入 ' + formatCount(importedCount) + ' 张图片'];
      if (ignoredCount > 0) tips.push('已忽略 ' + formatCount(ignoredCount) + ' 个非图片文件');
      if (failedCount > 0) tips.push(formatCount(failedCount) + ' 张加载失败');
      // 时长 3500ms，便于读完较长的汇总内容（其他 Toast 仍为默认 2000ms）
      showToast(tips.join('，'), 3500);
    }

    renderImageList();
    // 如果还没有选中图片，自动选中第一张新上传的
    if (state.selectedIndex < 0 && state.images.length > 0) {
      // 用成功导入的数量反推本次第一张的下标，避免有文件加载失败时下标错位
      state.selectedIndex = state.images.length - importedCount;
    } else if (state.selectedIndex >= 0) {
      // 保持之前选中的索引有效
      if (state.selectedIndex >= state.images.length) {
        state.selectedIndex = state.images.length - 1;
      }
    }
    renderImageList(); // 重新渲染以更新选中状态
    updatePreview();
  }

  /**
   * 打开"选择文件夹"对话框
   * 优先触发带 webkitdirectory 的目录输入，让用户一次导入整个目录的图片；
   * 浏览器不支持目录选择时提示用户并回退到普通图片文件选择，保证按钮始终有反馈。
   */
  function triggerFolderPick() {
    // 'webkitdirectory' in folderInput 用于检测当前浏览器是否支持目录选择
    if (folderInput && 'webkitdirectory' in folderInput) {
      // 目录选择：显示"等待选择文件…"加载弹窗
      openPickerWithLoading(folderInput, true);
      return;
    }
    showToast('当前浏览器不支持选择文件夹，请改用选择图片');
    // 回退到普通文件选择：不显示等待弹窗
    openPickerWithLoading(fileInput, false);
  }

  /**
   * 渲染图片缩略图列表
   */
  function renderImageList() {
    // 更新数量文字
    imageCount.textContent = '已选 ' + state.images.length + ' 张';
    downloadBatchBtn.disabled = state.images.length === 0;

    if (state.images.length === 0) {
      imageThumbs.innerHTML = '';
      previewCanvas.classList.remove('visible');
      previewEmptyState.classList.remove('hidden');
      previewFilename.textContent = '请先上传图片';
      downloadSingleBtn.disabled = true;
      emptyListTip.classList.remove('hidden');
      return;
    }

    // 有图片时隐藏空列表提示
    emptyListTip.classList.add('hidden');

    let html = '';
    state.images.forEach(function(item, index) {
      const isSelected = index === state.selectedIndex;
      html += `
        <div class="thumb-item ${isSelected ? 'selected' : ''}" data-index="${index}">
          <img src="${item.image.src}" alt="${item.name}">
          <div class="thumb-name" title="${item.name}">${item.name}</div>
          <button class="thumb-remove" data-index="${index}" title="删除">×</button>
        </div>
      `;
    });
    imageThumbs.innerHTML = html;

    // 绑定点击事件（委托）
    imageThumbs.querySelectorAll('.thumb-item').forEach(function(el) {
      el.addEventListener('click', function(e) {
        if (e.target.classList.contains('thumb-remove')) return;
        const idx = parseInt(el.dataset.index);
        selectImage(idx);
      });
    });

    // 绑定删除按钮事件
    imageThumbs.querySelectorAll('.thumb-remove').forEach(function(btn) {
      btn.addEventListener('click', function(e) {
        e.stopPropagation();
        const idx = parseInt(btn.dataset.index);
        removeImage(idx);
      });
    });

    // 更新当前选中图片的文件名
    if (state.selectedIndex >= 0 && state.images[state.selectedIndex]) {
      previewFilename.textContent = state.images[state.selectedIndex].name;
      downloadSingleBtn.disabled = false;
    }
  }

  /**
   * 选中指定索引的图片
   */
  function selectImage(index) {
    if (index < 0 || index >= state.images.length) return;
    state.selectedIndex = index;
    renderImageList();
    updatePreview();
  }

  /**
   * 删除指定索引的图片
   */
  function removeImage(index) {
    if (index < 0 || index >= state.images.length) return;
    state.images.splice(index, 1);

    // 调整选中索引
    if (state.selectedIndex >= state.images.length) {
      state.selectedIndex = state.images.length - 1;
    } else if (state.selectedIndex > index) {
      state.selectedIndex--;
    }

    renderImageList();
    updatePreview();
  }

  /**
   * 清空全部图片
   * 若此刻正在导入，会先递增导入令牌中止当前批次的后续读取，再清空列表
   */
  function clearAllImages() {
    importRunId++;
    state.images = [];
    state.selectedIndex = -1;
    renderImageList();
    updatePreview();
  }

  // ====== Tab 切换 ======

  /**
   * 初始化 Tab 切换
   */
  function initTabs() {
    document.querySelectorAll('.tab-btn').forEach(function(btn) {
      btn.addEventListener('click', function() {
        const tabId = btn.dataset.tab;
        // 更新按钮激活状态
        document.querySelectorAll('.tab-btn').forEach(function(b) { b.classList.remove('active'); });
        btn.classList.add('active');
        // 更新内容显示
        document.querySelectorAll('.tab-content').forEach(function(content) {
          content.classList.remove('active');
        });
        const target = document.getElementById('tab-' + tabId);
        if (target) target.classList.add('active');
      });
    });
  }

  // ====== 布局控件联动 ======

  /**
   * 根据当前水印模式，显示/隐藏对应的控件组
   */
  function updateModeUI() {
    const mode = getRadioValue('watermarkMode');
    if (mode === 'tiled') {
      // 平铺模式：隐藏位置按钮和内边距，显示间距
      positionGroup.classList.add('hidden');
      paddingGroup.classList.add('hidden');
      tileSpacingGroup.classList.remove('hidden');
    } else {
      // 单张模式：显示位置和内边距，隐藏间距
      positionGroup.classList.remove('hidden');
      paddingGroup.classList.remove('hidden');
      tileSpacingGroup.classList.add('hidden');
    }
  }

  /**
   * 根据输出格式，显示/隐藏压缩质量滑块
   */
  function updateFormatUI() {
    const fmt = outputFormat.value;
    if (fmt === 'image/png') {
      qualityGroup.classList.add('hidden');
    } else {
      qualityGroup.classList.remove('hidden');
    }
    state.outputFormat = fmt;
  }

  // ====== Logo 水印 ======

  /**
   * 处理 Logo 文件上传
   */
  async function handleLogoFile(file) {
    try {
      const image = await fileToImage(file);
      state.logoImage = image;
      state.logoFileName = file.name;
      logoPreview.src = image.src;
      logoPreview.classList.remove('hidden');
      logoPlaceholder.classList.add('hidden');
      logoSettingsGroup.classList.remove('hidden');
      showToast('Logo 上传成功');
      updatePreview();
    } catch (err) {
      console.error(err);
      showToast('Logo 加载失败');
    }
  }

  /**
   * 清除 Logo
   */
  function clearLogo() {
    state.logoImage = null;
    state.logoFileName = '';
    logoPreview.classList.add('hidden');
    logoPlaceholder.classList.remove('hidden');
    logoSettingsGroup.classList.add('hidden');
    // 重置 Logo 上传区域
    logoUploadArea.classList.remove('has-logo');
    updatePreview();
  }

  // ====== 导出按钮事件 ======

  /**
   * 单图下载
   */
  async function handleDownloadSingle() {
    if (state.selectedIndex < 0 || !state.images[state.selectedIndex]) {
      showToast('请先选择一张图片');
      return;
    }

    refreshConfigFromUI();
    const item = state.images[state.selectedIndex];

    try {
      showProgress('正在生成图片...');
      const blob = await window.Export.exportSingle(
        item.image,
        state.watermarkCfg,
        state.outputFormat,
        state.quality,
        item.name
      );
      hideProgress();
      showToast('下载成功！文件大小: ' + formatFileSize(blob.size));
    } catch (err) {
      hideProgress();
      console.error(err);
      showToast('导出失败: ' + err.message);
    }
  }

  /**
   * 批量 ZIP 下载
   */
  async function handleDownloadBatch() {
    if (state.images.length === 0) {
      showToast('请先上传图片');
      return;
    }

    refreshConfigFromUI();

    try {
      showProgress('正在批量处理...');
      const blob = await window.Export.exportBatch(
        state.images,
        state.watermarkCfg,
        state.outputFormat,
        state.quality,
        function(processed, total) {
          updateProgress(
            Math.round(processed / total * 100),
            '正在处理 (' + processed + '/' + total + ')...'
          );
        }
      );
      hideProgress();
      showToast('批量下载完成！共 ' + state.images.length + ' 张');
    } catch (err) {
      hideProgress();
      console.error(err);
      showToast('批量导出失败: ' + err.message);
    }
  }

  /**
   * 格式化文件大小显示
   */
  function formatFileSize(bytes) {
    if (bytes < 1024) return bytes + ' B';
    if (bytes < 1024 * 1024) return (bytes / 1024).toFixed(1) + ' KB';
    return (bytes / (1024 * 1024)).toFixed(2) + ' MB';
  }

  // ====== 事件绑定 ======

  /**
   * 绑定所有 UI 事件
   */
  function bindEvents() {
    // --- Tab 切换 ---
    initTabs();

    // --- 图片上传 ---
    // 选择图片文件：直接打开对话框，不显示等待弹窗（通常只有一两张图，弹窗反而打断体验）
    selectFilesBtn.addEventListener('click', function() {
      openPickerWithLoading(fileInput, false);
    });

    fileInput.addEventListener('change', function(e) {
      handlePickedFiles(e.target.files, fileInput);
    });

    // 用户在选择框中点"取消"：现代 Chrome/Edge 会在 input 上派发 cancel 事件，
    // 这是最可靠的取消信号，收到即复位（不支持的浏览器不会触发，不影响正常导入）
    fileInput.addEventListener('cancel', function() {
      resetPickerState();
    });

    // 目录选择输入：webkitdirectory 会把目录下所有文件一次性返回，
    // 非图片文件由 addImages 内部按扩展名/MIME 过滤
    folderInput.addEventListener('change', function(e) {
      handlePickedFiles(e.target.files, folderInput);
    });

    folderInput.addEventListener('cancel', function() {
      resetPickerState();
    });

    // 预览区空状态按钮 - 选择图片（同样不显示等待弹窗）
    previewSelectBtn.addEventListener('click', function() {
      openPickerWithLoading(fileInput, false);
    });

    // 预览区空状态按钮 - 选择文件夹（唯一显示等待弹窗的入口）
    previewFolderBtn.addEventListener('click', triggerFolderPick);

    // 系统对话框关闭后的兜底：window focus 与 visibilitychange 两条路径都处理一次，
    // 用于在"用户取消选择、没有 change 事件"时收掉加载态
    window.addEventListener('focus', handlePickerFocusBack);
    document.addEventListener('visibilitychange', function() {
      if (!document.hidden) handlePickerFocusBack();
    });

    // 预览区拖拽上传（空状态 + 有状态都支持）
    ['dragenter', 'dragover'].forEach(function(ev) {
      previewCanvasWrapper.addEventListener(ev, function(e) {
        e.preventDefault();
        e.stopPropagation();
        previewDropOverlay.classList.add('visible');
      });
    });

    ['dragleave'].forEach(function(ev) {
      previewCanvasWrapper.addEventListener(ev, function(e) {
        e.preventDefault();
        e.stopPropagation();
        // 只有真正离开预览区时才隐藏（避免子元素触发）
        if (!previewCanvasWrapper.contains(e.relatedTarget)) {
          previewDropOverlay.classList.remove('visible');
        }
      });
    });

    previewCanvasWrapper.addEventListener('drop', function(e) {
      e.preventDefault();
      e.stopPropagation();
      previewDropOverlay.classList.remove('visible');
      const files = e.dataTransfer.files;
      if (files && files.length > 0) {
        addImages(files);
      }
    });

    // 防止整个页面也被拖拽触发
    ['dragover', 'drop'].forEach(function(ev) {
      document.body.addEventListener(ev, function(e) {
        e.preventDefault();
      });
    });

    // 清空全部
    clearAllBtn.addEventListener('click', function() {
      if (state.images.length > 0 && confirm('确定要清空全部图片吗？')) {
        clearAllImages();
      }
    });

    // --- 放大预览 ---
    /**
     * 放大预览的缩放档位（100% = 图片刚好完整适应弹窗可视区）
     * 下限 50% 避免缩到看不清，上限 300% 避免画布像素被过度放大而发虚
     */
    const ZOOM_STEPS = [0.5, 0.75, 1, 1.25, 1.5, 2, 2.5, 3];
    /** 100% 所在档位下标：打开弹窗与点击比例徽标时复位到这里 */
    const ZOOM_BASE_INDEX = ZOOM_STEPS.indexOf(1);

    /** 当前缩放档位下标 */
    let zoomStepIndex = ZOOM_BASE_INDEX;

    /**
     * 把当前缩放档位应用到放大预览画布
     * 计算方式：先求"图片完整适应可视区"的显示尺寸作为 100% 基准，再乘以当前档位；
     * 画布改为显式宽高并取消 max 限制，超出可视区后由弹窗 body 滚动查看
     * @param {boolean} keepCenter - true 时保持缩放前后的视图中心，false 时回到初始位置
     */
    function applyZoomSize(keepCenter) {
      if (zoomCanvas.width === 0 || zoomCanvas.height === 0) return;

      // 用计算样式取 body 内边距，兼容移动端可能的 padding 调整
      const bodyStyle = window.getComputedStyle(zoomModalBody);
      const padX = parseFloat(bodyStyle.paddingLeft) + parseFloat(bodyStyle.paddingRight);
      const padY = parseFloat(bodyStyle.paddingTop) + parseFloat(bodyStyle.paddingBottom);
      const availW = zoomModalBody.clientWidth - padX;
      const availH = zoomModalBody.clientHeight - padY;
      if (availW <= 0 || availH <= 0) return;

      // 记录缩放前视图中心在整体内容中的比例，缩放后还原到同一观察位置
      const prevScrollW = zoomModalBody.scrollWidth || 1;
      const prevScrollH = zoomModalBody.scrollHeight || 1;
      const centerRatioX = (zoomModalBody.scrollLeft + zoomModalBody.clientWidth / 2) / prevScrollW;
      const centerRatioY = (zoomModalBody.scrollTop + zoomModalBody.clientHeight / 2) / prevScrollH;

      const level = ZOOM_STEPS[zoomStepIndex];
      // 100% 基准：完整放下图片，且小图不强行拉伸（fitScale 最大为 1）
      const fitScale = Math.min(availW / zoomCanvas.width, availH / zoomCanvas.height, 1);
      zoomCanvas.style.maxWidth = 'none';
      zoomCanvas.style.maxHeight = 'none';
      zoomCanvas.style.width = Math.max(1, Math.round(zoomCanvas.width * fitScale * level)) + 'px';
      zoomCanvas.style.height = Math.max(1, Math.round(zoomCanvas.height * fitScale * level)) + 'px';

      // 同步比例显示与边界按钮状态
      zoomResetBtn.textContent = Math.round(level * 100) + '%';
      zoomOutBtn.disabled = zoomStepIndex <= 0;
      zoomInBtn.disabled = zoomStepIndex >= ZOOM_STEPS.length - 1;

      if (keepCenter) {
        zoomModalBody.scrollLeft = centerRatioX * zoomModalBody.scrollWidth - zoomModalBody.clientWidth / 2;
        zoomModalBody.scrollTop = centerRatioY * zoomModalBody.scrollHeight - zoomModalBody.clientHeight / 2;
      }
    }

    /**
     * 按步数切换缩放档位
     * @param {number} delta - 正数放大、负数缩小；到达边界档位后不再变化
     */
    function stepZoom(delta) {
      const nextIndex = Math.min(ZOOM_STEPS.length - 1, Math.max(0, zoomStepIndex + delta));
      if (nextIndex === zoomStepIndex) return;
      zoomStepIndex = nextIndex;
      applyZoomSize(true);
    }

    /**
     * 复位到 100%（适应可视区）并回到初始居中位置
     */
    function resetZoom() {
      zoomStepIndex = ZOOM_BASE_INDEX;
      applyZoomSize(false);
      zoomModalBody.scrollLeft = 0;
      zoomModalBody.scrollTop = 0;
    }

    /**
     * 打开放大预览弹窗
     * 将当前 canvas 水印渲染结果绘制到 zoomCanvas，并复位到 100% 缩放
     */
    function openZoomModal() {
      if (state.selectedIndex < 0 || !state.images[state.selectedIndex]) return;
      const current = state.images[state.selectedIndex];
      zoomModalTitle.textContent = current.name;
      // renderPreview 内部会按原图像素尺寸重置 canvas 宽高，保证放大查看时有足够细节
      window.Watermark.renderPreview(zoomCanvas, current.image, state.watermarkCfg);
      // 每次打开都回到 100%，避免沿用上一张图的缩放档位
      zoomStepIndex = ZOOM_BASE_INDEX;
      zoomModal.classList.remove('hidden');
      // 弹窗显示后 body 才有实际尺寸，此时才能计算"适应可视区"的基准大小
      applyZoomSize(false);
    }

    /**
     * 关闭放大预览弹窗
     */
    function closeZoomModal() {
      zoomModal.classList.add('hidden');
    }

    previewZoomBtn.addEventListener('click', openZoomModal);
    previewCanvas.addEventListener('dblclick', openZoomModal); // 双击 canvas 也可放大
    zoomModalClose.addEventListener('click', closeZoomModal);
    // 缩放按钮：点击只改变档位，事件在头部栏内不会冒泡到遮罩关闭逻辑
    zoomOutBtn.addEventListener('click', function() { stepZoom(-1); });
    zoomInBtn.addEventListener('click', function() { stepZoom(1); });
    zoomResetBtn.addEventListener('click', resetZoom);
    // 窗口尺寸变化时按当前档位重新适配，保持视图中心不变
    window.addEventListener('resize', function() {
      if (!zoomModal.classList.contains('hidden')) applyZoomSize(true);
    });
    zoomModal.addEventListener('click', function(e) {
      // 点击遮罩关闭
      if (e.target === zoomModal) closeZoomModal();
    });
    document.addEventListener('keydown', function(e) {
      // ESC 关闭
      if (e.key === 'Escape' && !zoomModal.classList.contains('hidden')) {
        closeZoomModal();
      }
    });

    // --- Logo 上传 ---
    logoUploadArea.addEventListener('click', function() {
      logoInput.click();
    });

    logoInput.addEventListener('change', function(e) {
      if (e.target.files && e.target.files[0]) {
        handleLogoFile(e.target.files[0]);
      }
      logoInput.value = '';
    });

    ['dragenter', 'dragover'].forEach(function(ev) {
      logoUploadArea.addEventListener(ev, function(e) {
        e.preventDefault();
        e.stopPropagation();
        logoUploadArea.classList.add('dragover');
      });
    });

    ['dragleave', 'drop'].forEach(function(ev) {
      logoUploadArea.addEventListener(ev, function(e) {
        e.preventDefault();
        e.stopPropagation();
        logoUploadArea.classList.remove('dragover');
      });
    });

    logoUploadArea.addEventListener('drop', function(e) {
      const file = e.dataTransfer.files[0];
      if (file && file.type.startsWith('image/')) {
        handleLogoFile(file);
      }
    });

    // --- 文字设置控件 ---
    textContent.addEventListener('input', updatePreview);
    fontFamily.addEventListener('change', updatePreview);
    fontSize.addEventListener('input', function() {
      fontSizeValue.textContent = fontSize.value + 'px';
      updatePreview();
    });
    textColor.addEventListener('input', function() {
      textColorHex.value = textColor.value;
      updatePreview();
    });
    textColorHex.addEventListener('change', function() {
      // 校验十六进制颜色
      if (/^#[0-9a-fA-F]{6}$/.test(textColorHex.value)) {
        textColor.value = textColorHex.value;
        updatePreview();
      } else {
        textColorHex.value = textColor.value;
      }
    });
    fontWeight.addEventListener('change', updatePreview);

    // --- 显示/位置控件 ---
    opacity.addEventListener('input', function() {
      opacityValue.textContent = opacity.value + '%';
      updatePreview();
    });
    rotation.addEventListener('input', function() {
      rotationValue.textContent = rotation.value + '°';
      updatePreview();
    });
    padding.addEventListener('input', function() {
      paddingValue.textContent = padding.value + 'px';
      updatePreview();
    });
    tileSpacing.addEventListener('input', function() {
      tileSpacingValue.textContent = tileSpacing.value + 'px';
      updatePreview();
    });
    logoSize.addEventListener('input', function() {
      logoSizeValue.textContent = logoSize.value + '%';
      updatePreview();
    });

    // --- 水印模式切换 ---
    document.querySelectorAll('input[name="watermarkMode"]').forEach(function(radio) {
      radio.addEventListener('change', function() {
        updateModeUI();
        updatePreview();
      });
    });

    // --- 9点位置按钮 ---
    document.querySelectorAll('.pos-btn').forEach(function(btn) {
      btn.addEventListener('click', function() {
        document.querySelectorAll('.pos-btn').forEach(function(b) {
          b.classList.remove('active');
        });
        btn.classList.add('active');
        updatePreview();
      });
    });

    // --- 输出格式 ---
    outputFormat.addEventListener('change', function() {
      updateFormatUI();
    });

    // --- 压缩质量 ---
    quality.addEventListener('input', function() {
      qualityValue.textContent = quality.value + '%';
    });

    // --- 导出按钮 ---
    downloadSingleBtn.addEventListener('click', handleDownloadSingle);
    downloadBatchBtn.addEventListener('click', handleDownloadBatch);

    // --- 导入进度弹窗：导入结束后才允许关闭 ---
    // 确认按钮：禁用态（导入中）点击无效，完成后点击关闭弹窗
    importProgressOkBtn.addEventListener('click', function() {
      if (!canCloseImportProgress()) return;
      hideImportProgress();
    });

    // 点击遮罩关闭：只认遮罩本身，点弹窗内部不关闭；导入中忽略
    importProgressModal.addEventListener('click', function(e) {
      if (e.target !== importProgressModal) return;
      if (!canCloseImportProgress()) return;
      hideImportProgress();
    });

    // ESC 关闭：导入中忽略，避免误关看不到结果
    document.addEventListener('keydown', function(e) {
      if (e.key !== 'Escape') return;
      if (!canCloseImportProgress()) return;
      hideImportProgress();
    });

    // --- 选择期加载弹窗：弹窗按钮 / 遮罩 / ESC 三个出口都走统一复位 ---
    importLoadingCancel.addEventListener('click', function(e) {
      e.stopPropagation();
      if (!isPickingFiles) return;
      cancelPickerLoading();
    });

    importLoadingModal.addEventListener('click', function(e) {
      // 只认遮罩本身，点弹窗内部不关闭；未在等待时忽略
      if (e.target !== importLoadingModal) return;
      if (!isPickingFiles) return;
      cancelPickerLoading();
    });

    document.addEventListener('keydown', function(e) {
      if (e.key !== 'Escape') return;
      if (!isPickingFiles) return;
      cancelPickerLoading();
    });

    // 窗口失焦通常意味着系统对话框已弹出，用于看门狗判断"选择框是否真的打开了"
    window.addEventListener('blur', function() {
      if (isPickingFiles) pickerDialogSeen = true;
    });

    // --- ESC 键隐藏弹窗 ---
    document.addEventListener('keydown', function(e) {
      if (e.key === 'Escape' && !progressModal.classList.contains('hidden')) {
        // 不允许用户取消正在进行的处理
      }
    });
  }

  // ====== 初始化 ======

  /**
   * 应用初始默认值到 UI
   */
  function initUI() {
    // 同步滑块显示值
    fontSizeValue.textContent = fontSize.value + 'px';
    opacityValue.textContent = opacity.value + '%';
    rotationValue.textContent = rotation.value + '°';
    paddingValue.textContent = padding.value + 'px';
    tileSpacingValue.textContent = tileSpacing.value + 'px';
    logoSizeValue.textContent = logoSize.value + '%';
    qualityValue.textContent = quality.value + '%';

    // 检测 WebP 支持
    if (!window.Export.isWebPSupported()) {
      const webpOption = outputFormat.querySelector('option[value="image/webp"]');
      if (webpOption) {
        webpOption.disabled = true;
        webpOption.textContent = 'WebP（当前浏览器不支持）';
      }
      if (outputFormat.value === 'image/webp') {
        outputFormat.value = 'image/jpeg';
      }
    }

    // 根据默认值更新 UI 分组显示
    updateModeUI();
    updateFormatUI();
  }

  /**
   * 应用初始化
   */
  function init() {
    initUI();
    bindEvents();
  }

  // DOM 加载完成后启动
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }

})();
