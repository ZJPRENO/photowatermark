/**
 * 导出下载模块
 * 负责：单图下载、批量 ZIP 打包、文件格式转换、Canvas.toBlob 压缩
 * 依赖 JSZip（CDN 加载），挂载到 window.Export 对象
 */
(function(global) {
  'use strict';

  /**
   * 将 Canvas 转为 Blob（Promise 封装）
   * @param {HTMLCanvasElement} canvas - 渲染好水印的 Canvas
   * @param {string} mimeType - 输出 MIME type: image/png | image/jpeg | image/webp
   * @param {number} quality - 压缩质量 0-1（仅 JPEG/WebP 生效）
   * @returns {Promise<Blob>}
   */
  function canvasToBlob(canvas, mimeType, quality) {
    return new Promise((resolve, reject) => {
      if (mimeType === 'image/png') {
        // PNG 为无损格式，不支持 quality 参数
        canvas.toBlob(function(blob) {
          if (blob) resolve(blob);
          else reject(new Error('Canvas.toBlob 转换失败'));
        }, mimeType);
      } else {
        canvas.toBlob(function(blob) {
          if (blob) resolve(blob);
          else reject(new Error('Canvas.toBlob 转换失败'));
        }, mimeType, quality);
      }
    });
  }

  /**
   * 根据 MIME type 生成文件扩展名
   * @param {string} mimeType - MIME type
   * @returns {string} 文件扩展名（不含点）
   */
  function mimeToExtension(mimeType) {
    switch (mimeType) {
      case 'image/png':  return 'png';
      case 'image/jpeg': return 'jpg';
      case 'image/webp': return 'webp';
      default:           return 'png';
    }
  }

  /**
   * 安全地提取文件名（去掉扩展名，防止特殊字符）
   * @param {string} originalName - 原始文件名
   * @returns {string} 去掉扩展名后的安全文件名
   */
  function getBaseName(originalName) {
    if (!originalName) return 'watermarked';
    // 去掉最后一个点及之后的内容
    const dotIndex = originalName.lastIndexOf('.');
    const baseName = dotIndex > 0 ? originalName.substring(0, dotIndex) : originalName;
    // 清理文件名中的特殊字符
    return baseName.replace(/[\\/:*?"<>|]/g, '_');
  }

  /**
   * 触发浏览器下载 Blob
   * @param {Blob} blob - 要下载的 Blob 对象
   * @param {string} filename - 下载文件名
   */
  function triggerDownload(blob, filename) {
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    // 延迟释放 URL，确保下载启动
    setTimeout(function() { URL.revokeObjectURL(url); }, 1000);
  }

  /**
   * 导出单张水印图片
   * @param {HTMLImageElement} image - 原图
   * @param {object} watermarkCfg - 水印配置
   * @param {string} outputFormat - MIME type: image/png | image/jpeg | image/webp
   * @param {number} quality - 压缩质量 0-100
   * @param {string} originalName - 原始文件名（用于生成下载文件名）
   * @returns {Promise<Blob>} 导出的 Blob（也会触发下载）
   */
  async function exportSingle(image, watermarkCfg, outputFormat, quality, originalName) {
    // 1. 创建水印 Canvas
    const canvas = global.Watermark.createWatermarkedCanvas(image, watermarkCfg);

    // 2. 转为 Blob
    const qualityFloat = (outputFormat === 'image/png') ? undefined : (quality / 100);
    const blob = await canvasToBlob(canvas, outputFormat, qualityFloat);

    // 3. 生成下载文件名
    const ext = mimeToExtension(outputFormat);
    const baseName = getBaseName(originalName);
    const filename = baseName + '_watermarked.' + ext;

    // 4. 触发下载
    triggerDownload(blob, filename);

    return blob;
  }

  /**
   * 批量导出所有图片为 ZIP 压缩包
   * @param {Array<{image: HTMLImageElement, name: string}>} items - 图片数组
   * @param {object} watermarkCfg - 水印配置
   * @param {string} outputFormat - MIME type
   * @param {number} quality - 压缩质量 0-100
   * @param {Function} onProgress - 进度回调 (processed, total) => void
   * @returns {Promise<Blob>} ZIP 文件 Blob
   */
  async function exportBatch(items, watermarkCfg, outputFormat, quality, onProgress) {
    if (!global.JSZip) {
      throw new Error('JSZip 未加载，无法批量下载。请检查网络连接。');
    }

    const zip = new global.JSZip();
    const ext = mimeToExtension(outputFormat);
    const qualityFloat = (outputFormat === 'image/png') ? undefined : (quality / 100);
    const total = items.length;

    // 遍历每张图片，渲染水印后加入 ZIP
    for (let i = 0; i < total; i++) {
      const item = items[i];
      const canvas = global.Watermark.createWatermarkedCanvas(item.image, watermarkCfg);
      const blob = await canvasToBlob(canvas, outputFormat, qualityFloat);

      // 生成 ZIP 中的文件名
      const baseName = getBaseName(item.name) || ('image_' + (i + 1));
      const zipName = baseName + '.' + ext;

      zip.file(zipName, blob);

      // 进度回调
      if (onProgress) {
        onProgress(i + 1, total);
      }
    }

    // 生成 ZIP Blob
    const zipBlob = await zip.generateAsync({ type: 'blob' });

    // 触发下载
    const timestamp = new Date().toISOString().slice(0, 19).replace(/[:T]/g, '-');
    triggerDownload(zipBlob, 'watermarked_' + timestamp + '.zip');

    return zipBlob;
  }

  /**
   * 检测浏览器是否支持 WebP 格式输出
   * @returns {boolean}
   */
  function isWebPSupported() {
    const canvas = document.createElement('canvas');
    canvas.width = 1;
    canvas.height = 1;
    try {
      return canvas.toDataURL('image/webp').indexOf('data:image/webp') === 0;
    } catch (e) {
      return false;
    }
  }

  // 暴露公共 API
  global.Export = {
    exportSingle: exportSingle,
    exportBatch: exportBatch,
    canvasToBlob: canvasToBlob,
    isWebPSupported: isWebPSupported,
    mimeToExtension: mimeToExtension,
  };

})(window);
