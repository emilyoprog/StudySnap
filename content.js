// StudySnap — Content Script
// Handles the crop selection overlay

let cropActive = false;

chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  if (msg.type === 'START_CROP') {
    if (cropActive) {
      sendResponse({ error: 'Crop già attivo' });
      return true;
    }
    startCrop(sendResponse);
    return true; // async
  }
  if (msg.type === 'CANCEL_CROP') {
    cancelCropGlobal();
    sendResponse({ ok: true });
    return true;
  }
});

let cleanupFn = null;

function cancelCropGlobal() {
  if (cleanupFn) cleanupFn();
}

function startCrop(callback) {
  cropActive = true;

  // Build overlay
  const overlay = document.createElement('div');
  overlay.id = 'studysnap-crop-overlay';

  const mask = document.createElement('div');
  mask.id = 'studysnap-mask';
  overlay.appendChild(mask);

  const hint = document.createElement('div');
  hint.id = 'studysnap-hint';
  hint.textContent = 'Trascina per selezionare · ESC per annullare';
  overlay.appendChild(hint);

  document.body.appendChild(overlay);
  document.body.style.overflow = 'hidden';

  let startX, startY, selBox;
  let finished = false;

  function cleanup(cb) {
    if (finished) return;
    finished = true;
    overlay.removeEventListener('mousedown', onMouseDown);
    overlay.removeEventListener('mousemove', onMouseMove);
    overlay.removeEventListener('mouseup', onMouseUp);
    document.removeEventListener('keydown', onKeyDown);
    if (overlay.parentNode) overlay.parentNode.removeChild(overlay);
    document.body.style.overflow = '';
    cropActive = false;
    cleanupFn = null;
    if (cb) cb();
  }

  cleanupFn = () => cleanup(() => callback({ cancelled: true }));

  function onMouseDown(e) {
    e.preventDefault();
    e.stopPropagation();
    startX = e.clientX;
    startY = e.clientY;

    if (selBox) selBox.remove();
    selBox = document.createElement('div');
    selBox.id = 'studysnap-selection';
    overlay.appendChild(selBox);
    updateBox(selBox, startX, startY, startX, startY);
  }

  function onMouseMove(e) {
    if (!selBox) return;
    updateBox(selBox, startX, startY, e.clientX, e.clientY);
  }

  async function onMouseUp(e) {
    if (!selBox || startX === undefined) return;

    const x1 = Math.min(startX, e.clientX);
    const y1 = Math.min(startY, e.clientY);
    const x2 = Math.max(startX, e.clientX);
    const y2 = Math.max(startY, e.clientY);
    const w  = x2 - x1;
    const h  = y2 - y1;

    if (w < 10 || h < 10) {
      // Too small — reset selection
      selBox.remove();
      selBox = null;
      return;
    }

    // Hide overlay visually before capture so it doesn't appear in screenshot
    overlay.style.display = 'none';

    try {
      // 1. Ask background to capture the visible tab
      const capResp = await chrome.runtime.sendMessage({
        type: 'CAPTURE_VIEWPORT_ONLY', // new type: capture but DON'T store yet
        meta: { title: document.title, url: location.href }
      });

      if (!capResp || capResp.error) {
        throw new Error(capResp?.error || 'Capture failed');
      }

      // 2. Crop the screenshot client-side
      const dpr = window.devicePixelRatio || 1;
      const cropped = await cropImage(capResp.dataUrl, x1 * dpr, y1 * dpr, w * dpr, h * dpr);

      // 3. Store the cropped version
      const saveResp = await chrome.runtime.sendMessage({
        type: 'SAVE_CROP',
        dataUrl: cropped,
        title: document.title,
        url: location.href
      });

      cleanup(() => callback({ count: saveResp.count, dataUrl: cropped }));

    } catch (err) {
      cleanup(() => callback({ error: err.message }));
    }
  }

  function onKeyDown(e) {
    if (e.key === 'Escape') {
      cleanup(() => callback({ cancelled: true }));
    }
  }

  overlay.addEventListener('mousedown', onMouseDown);
  overlay.addEventListener('mousemove', onMouseMove);
  overlay.addEventListener('mouseup', onMouseUp);
  document.addEventListener('keydown', onKeyDown);
}

function updateBox(el, x1, y1, x2, y2) {
  el.style.left   = Math.min(x1, x2) + 'px';
  el.style.top    = Math.min(y1, y2) + 'px';
  el.style.width  = Math.abs(x2 - x1) + 'px';
  el.style.height = Math.abs(y2 - y1) + 'px';
}

function cropImage(dataUrl, x, y, w, h) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => {
      const canvas = document.createElement('canvas');
      canvas.width  = Math.round(w);
      canvas.height = Math.round(h);
      const ctx = canvas.getContext('2d');
      ctx.drawImage(img, Math.round(x), Math.round(y), Math.round(w), Math.round(h), 0, 0, Math.round(w), Math.round(h));
      resolve(canvas.toDataURL('image/png'));
    };
    img.onerror = () => reject(new Error('Image load failed'));
    img.src = dataUrl;
  });
}
