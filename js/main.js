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

  // ====== DOM 引用 ======

  const $ = function(id) { return document.getElementById(id); };

  // 图片管理
  const uploadArea = $('uploadArea');
  const fileInput = $('fileInput');
  const selectFilesBtn = $('selectFilesBtn');
  const clearAllBtn = $('clearAllBtn');
  const imageThumbs = $('imageThumbs');
  const imageCount = $('imageCount');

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

  // ====== 图片管理 ======

  /**
   * 添加图片到列表
   * @param {Array<File>} files - File 对象数组
   */
  async function addImages(files) {
    if (!files || files.length === 0) return;

    const imageFiles = Array.from(files).filter(function(f) {
      return f.type.startsWith('image/');
    });

    if (imageFiles.length === 0) {
      showToast('请选择图片文件');
      return;
    }

    for (let i = 0; i < imageFiles.length; i++) {
      try {
        const file = imageFiles[i];
        const image = await fileToImage(file);
        state.images.push({
          file: file,
          name: file.name,
          image: image,
        });
      } catch (err) {
        console.error(err);
        showToast('加载失败: ' + imageFiles[i].name);
      }
    }

    renderImageList();
    // 如果还没有选中图片，自动选中第一张新上传的
    if (state.selectedIndex < 0 && state.images.length > 0) {
      state.selectedIndex = state.images.length - imageFiles.length;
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
   */
  function clearAllImages() {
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
    selectFilesBtn.addEventListener('click', function() {
      fileInput.click();
    });

    fileInput.addEventListener('change', function(e) {
      addImages(e.target.files);
      fileInput.value = ''; // 重置以便再次选同一文件
    });

    // 预览区空状态按钮 - 选择图片
    previewSelectBtn.addEventListener('click', function() {
      fileInput.click();
    });

    // 预览区空状态按钮 - 选择文件夹
    previewFolderBtn.addEventListener('click', function() {
      fileInput.click(); // 浏览器安全限制，folder 方式需特殊处理，先用 file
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
     * 打开放大预览弹窗
     * 将当前 canvas 水印渲染结果绘制到 zoomCanvas
     */
    function openZoomModal() {
      if (state.selectedIndex < 0 || !state.images[state.selectedIndex]) return;
      const current = state.images[state.selectedIndex];
      zoomModalTitle.textContent = current.name;
      // 使用更大尺寸的 canvas 以获得清晰画质
      const img = current.image;
      const maxDim = Math.max(img.naturalWidth, img.naturalHeight);
      const scale = maxDim > 2000 ? 1 : (2000 / maxDim);
      zoomCanvas.width = Math.round(img.naturalWidth * scale);
      zoomCanvas.height = Math.round(img.naturalHeight * scale);
      window.Watermark.renderPreview(zoomCanvas, img, state.watermarkCfg);
      zoomModal.classList.remove('hidden');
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
