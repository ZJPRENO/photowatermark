/**
 * 水印绘制核心模块
 * 负责：Canvas 水印渲染、文字水印、Logo水印、平铺模式、位置计算
 * 所有函数挂载到 window.Watermark 对象上，供 main.js 调用
 */
(function(global) {
  'use strict';

  /**
   * 水印配置默认值
   * 所有设置面板的值会同步到这个对象
   */
  const defaultConfig = {
    // 文字水印
    text: '© 2025',
    fontFamily: 'Arial, sans-serif',
    fontSize: 40,
    textColor: '#ffffff',
    fontWeight: 'bold',
    // Logo水印
    logoImage: null,          // HTMLImageElement 对象
    logoSizePercent: 15,      // Logo 占图片宽度百分比
    // 水印模式
    mode: 'single',           // 'single' | 'tiled'
    // 位置
    position: 'center',       // tl, tc, tr, ml, center, mr, bl, bc, br
    padding: 30,              // 内边距（仅 single 模式）
    tileSpacing: 80,          // 平铺间距（仅 tiled 模式）
    // 显示
    opacity: 0.5,             // 透明度 0-1
    rotation: 0,              // 旋转角度（度）
    // 使用哪种水印
    useTextWatermark: true,
    useLogoWatermark: false,
  };

  /**
   * 获取 9 点位置坐标
   * @param {number} canvasW - Canvas 宽度
   * @param {number} canvasH - Canvas 高度
   * @param {number} wmW - 水印宽度
   * @param {number} wmH - 水印高度
   * @param {string} pos - 位置标识符 (tl/tc/tr/ml/center/mr/bl/bc/br)
   * @param {number} padding - 内边距像素
   * @returns {{x: number, y: number}} 坐标
   */
  function getPosition(canvasW, canvasH, wmW, wmH, pos, padding) {
    // 考虑旋转时水印的外接矩形会变大，这里按原尺寸计算中心点
    let x = 0, y = 0;
    switch (pos) {
      case 'tl':
        x = padding;
        y = padding;
        break;
      case 'tc':
        x = canvasW / 2 - wmW / 2;
        y = padding;
        break;
      case 'tr':
        x = canvasW - wmW - padding;
        y = padding;
        break;
      case 'ml':
        x = padding;
        y = canvasH / 2 - wmH / 2;
        break;
      case 'center':
        x = canvasW / 2 - wmW / 2;
        y = canvasH / 2 - wmH / 2;
        break;
      case 'mr':
        x = canvasW - wmW - padding;
        y = canvasH / 2 - wmH / 2;
        break;
      case 'bl':
        x = padding;
        y = canvasH - wmH - padding;
        break;
      case 'bc':
        x = canvasW / 2 - wmW / 2;
        y = canvasH - wmH - padding;
        break;
      case 'br':
        x = canvasW - wmW - padding;
        y = canvasH - wmH - padding;
        break;
      default:
        x = canvasW / 2 - wmW / 2;
        y = canvasH / 2 - wmH / 2;
    }
    return { x, y };
  }

  /**
   * 在指定坐标绘制旋转的图形（文字或图片）
   * 通过 translate 到目标位置 -> rotate -> 绘制 -> restore 实现旋转
   * @param {CanvasRenderingContext2D} ctx - Canvas 上下文
   * @param {number} cx - 绘制中心点 X
   * @param {number} cy - 绘制中心点 Y
   * @param {number} angle - 旋转角度（度）
   * @param {Function} drawFn - 实际绘制函数，参数为(ctx)
   */
  function drawRotated(ctx, cx, cy, angle, drawFn) {
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate((angle * Math.PI) / 180);
    drawFn(ctx);
    ctx.restore();
  }

  /**
   * 测量文字尺寸
   * @param {CanvasRenderingContext2D} ctx - Canvas 上下文
   * @param {string} text - 文字内容
   * @param {string} font - CSS font 字符串
   * @returns {{width: number, height: number}} 文字尺寸
   */
  function measureText(ctx, text, font) {
    ctx.font = font;
    const metrics = ctx.measureText(text);
    return {
      width: metrics.width,
      height: parseInt(font) * 1.2, // 行高估算
    };
  }

  /**
   * 绘制单个水印（文字 + Logo 叠加）
   * @param {CanvasRenderingContext2D} ctx - Canvas 上下文
   * @param {number} x - 位置 X
   * @param {number} y - 位置 Y
   * @param {number} angle - 旋转角度
   * @param {number} opacity - 透明度
   * @param {object} cfg - 水印配置
   * @param {number} canvasW - Canvas 宽度
   */
  function drawWatermarkAt(ctx, x, y, angle, opacity, cfg, canvasW) {
    ctx.globalAlpha = opacity;

    // 绘制文字水印
    if (cfg.useTextWatermark && cfg.text) {
      const font = `${cfg.fontWeight} ${cfg.fontSize}px ${cfg.fontFamily}`;
      ctx.font = font;
      const textW = ctx.measureText(cfg.text).width;
      const textH = cfg.fontSize * 1.2;

      drawRotated(ctx, x + textW / 2, y + textH / 2, angle, function(c) {
        c.fillStyle = cfg.textColor;
        c.textAlign = 'left';
        c.textBaseline = 'top';
        c.fillText(cfg.text, 0, 0);
      });
    }

    // 绘制 Logo 水印（在文字水印之后，叠加在上层）
    if (cfg.useLogoWatermark && cfg.logoImage) {
      const logoW = canvasW * (cfg.logoSizePercent / 100);
      const ratio = cfg.logoImage.height / cfg.logoImage.width;
      const logoH = logoW * ratio;

      drawRotated(ctx, x + logoW / 2, y + logoH / 2, angle, function(c) {
        c.drawImage(cfg.logoImage, -logoW / 2, -logoH / 2, logoW, logoH);
      });
    }

    ctx.globalAlpha = 1;
  }

  /**
   * 获取水印整体尺寸（用于平铺模式计算）
   * @param {object} cfg - 水印配置
   * @param {number} canvasW - Canvas 宽度
   * @returns {{width: number, height: number}} 水印外接尺寸
   */
  function getWatermarkSize(cfg, canvasW) {
    // 获取文字水印尺寸
    let wmW = 0, wmH = 0;
    if (cfg.useTextWatermark && cfg.text) {
      const textFont = `${cfg.fontWeight} ${cfg.fontSize}px ${cfg.fontFamily}`;
      // 创建临时 canvas 来测量
      const tempCanvas = document.createElement('canvas');
      const tempCtx = tempCanvas.getContext('2d');
      tempCtx.font = textFont;
      wmW = tempCtx.measureText(cfg.text).width;
      wmH = cfg.fontSize * 1.2;
    }
    // 如果有 Logo，取两者较大值（平铺时让 Logo 与文字同时出现）
    if (cfg.useLogoWatermark && cfg.logoImage) {
      const logoW = canvasW * (cfg.logoSizePercent / 100);
      const ratio = cfg.logoImage.height / cfg.logoImage.width;
      const logoH = logoW * ratio;
      // 平铺模式下 logo 和 text 叠加时，整体尺寸取较大者 + 间距
      wmW = Math.max(wmW, logoW);
      wmH = Math.max(wmH, logoH);
    }
    return { width: wmW || 100, height: wmH || 30 };
  }

  /**
   * 在 Canvas 上绘制水印
   * @param {HTMLCanvasElement} canvas - 目标 Canvas
   * @param {object} cfg - 水印配置（会与默认值合并）
   */
  function drawOnCanvas(canvas, cfg) {
    const ctx = canvas.getContext('2d');
    const merged = Object.assign({}, defaultConfig, cfg);
    const W = canvas.width;
    const H = canvas.height;

    // 先检查是否有有效水印内容
    const hasText = merged.useTextWatermark && merged.text;
    const hasLogo = merged.useLogoWatermark && merged.logoImage;
    if (!hasText && !hasLogo) {
      return; // 没有水印内容，不绘制
    }

    if (merged.mode === 'tiled') {
      // 平铺模式：计算网格，循环绘制
      const wmSize = getWatermarkSize(merged, W);
      const spacing = merged.tileSpacing;
      // 水印总尺寸 + 间距
      const stepX = wmSize.width + spacing;
      const stepY = wmSize.height + spacing;

      for (let y = 0; y < H + stepY; y += stepY) {
        for (let x = 0; x < W + stepX; x += stepX) {
          drawWatermarkAt(ctx, x, y, merged.rotation, merged.opacity, merged, W);
        }
      }
    } else {
      // 单张模式：9点位置定位
      const wmSize = getWatermarkSize(merged, W);
      const pos = getPosition(W, H, wmSize.width, wmSize.height, merged.position, merged.padding);
      drawWatermarkAt(ctx, pos.x, pos.y, merged.rotation, merged.opacity, merged, W);
    }
  }

  /**
   * 渲染预览到 Canvas（用于 main.js 调用）
   * @param {HTMLCanvasElement} canvas - 预览 Canvas
   * @param {HTMLImageElement} image - 原图
   * @param {object} cfg - 水印配置
   */
  function renderPreview(canvas, image, cfg) {
    if (!image || !canvas) return;

    const ctx = canvas.getContext('2d');

    // 设置 Canvas 尺寸为图片的原始尺寸（保持清晰度）
    canvas.width = image.width;
    canvas.height = image.height;

    // 先绘制原图
    ctx.drawImage(image, 0, 0);

    // 再叠加水印
    drawOnCanvas(canvas, cfg);
  }

  /**
   * 异步创建离屏 Canvas 并渲染水印后的图片（用于导出）
   * @param {HTMLImageElement} image - 原图
   * @param {object} cfg - 水印配置
   * @returns {HTMLCanvasElement} 渲染好水印的 Canvas
   */
  function createWatermarkedCanvas(image, cfg) {
    const canvas = document.createElement('canvas');
    canvas.width = image.width;
    canvas.height = image.height;
    const ctx = canvas.getContext('2d');
    ctx.drawImage(image, 0, 0);
    drawOnCanvas(canvas, cfg);
    return canvas;
  }

  // 暴露公共 API
  global.Watermark = {
    defaultConfig: defaultConfig,
    renderPreview: renderPreview,
    createWatermarkedCanvas: createWatermarkedCanvas,
    drawOnCanvas: drawOnCanvas,
    getPosition: getPosition,
  };

})(window);
