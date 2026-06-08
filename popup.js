// StudySnap — Popup Controller
// Handles all UI logic: capture, gallery, PDF, AI summary

(async function () {
  'use strict';

  // ── State ───────────────────────────────────────────────────────────────
  let captureMode = 'viewport'; // 'viewport' | 'crop'
  let selectedStyle = 'schematico';
  let activeTab = null;
  let screenshots = []; // local mirror of bg session

  // ── DOM refs ─────────────────────────────────────────────────────────────
  const $ = id => document.getElementById(id);
  const tabs      = document.querySelectorAll('.tab');
  const panels    = document.querySelectorAll('.panel');
  const modeBtns  = document.querySelectorAll('.mode-btn');
  const styleOpts = document.querySelectorAll('.style-option');

  const btnCapture      = $('btn-capture');
  const btnPdf          = $('btn-pdf');
  const btnAi           = $('btn-ai');
  const btnClear        = $('btn-clear');
  const btnSettingsTab  = $('btn-settings-tab');
  const countBadge      = $('count-badge');
  const screensGrid     = $('screenshots-grid');
  const screensEmpty    = $('screenshots-empty');
  const captureHintText = $('capture-hint-text');
  const statusBar       = $('status-bar');
  const statusSpinner   = $('status-spinner');
  const statusText      = $('status-text');
  const modalOverlay    = $('modal-overlay');
  const modalClose      = $('modal-close');
  const modalCancel     = $('modal-cancel');
  const modalConfirm    = $('modal-confirm');
  const customStyleWrap = $('custom-style-wrap');
  const customStyleInput= $('custom-style-input');
  const previewOverlay  = $('preview-overlay');
  const previewImg      = $('preview-img');
  const toastEl         = $('toast');
  const noKeyBanner     = $('no-key-banner');

  // Settings
  const apiKeyInput   = $('api-key-input');
  const keyToggle     = $('key-toggle');
  const keyDot        = $('key-dot');
  const keyStatusText = $('key-status-text');
  const modelSelect   = $('model-select');
  const langSelect    = $('lang-select');
  const subjectInput  = $('subject-input');
  const notesInput    = $('notes-input');
  const saveBtn       = $('save-settings');

  // ── Init ─────────────────────────────────────────────────────────────────
  async function init() {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    activeTab = tab;

    await loadSettings();
    await syncScreenshots();
    renderGallery();
    updateExportButtons();
    checkKeyBanner();
  }

  // ── Tab navigation ────────────────────────────────────────────────────────
  tabs.forEach(tab => {
    tab.addEventListener('click', () => {
      tabs.forEach(t => t.classList.remove('active'));
      panels.forEach(p => p.classList.remove('active'));
      tab.classList.add('active');
      const panelId = 'panel-' + tab.dataset.tab;
      document.getElementById(panelId)?.classList.add('active');
    });
  });

  btnSettingsTab.addEventListener('click', () => {
    tabs.forEach(t => t.classList.remove('active'));
    panels.forEach(p => p.classList.remove('active'));
    document.getElementById('panel-settings').classList.add('active');
  });

  $('go-to-settings')?.addEventListener('click', () => {
    tabs.forEach(t => t.classList.remove('active'));
    panels.forEach(p => p.classList.remove('active'));
    document.getElementById('panel-settings').classList.add('active');
  });

  // ── Mode toggle ───────────────────────────────────────────────────────────
  modeBtns.forEach(btn => {
    btn.addEventListener('click', () => {
      modeBtns.forEach(b => b.classList.remove('active'));
      btn.classList.add('active');
      captureMode = btn.dataset.mode;
      captureHintText.textContent = captureMode === 'crop'
        ? 'Trascina per selezionare un\'area della pagina'
        : 'Cattura la pagina corrente in un clic';
    });
  });

  // ── Capture ───────────────────────────────────────────────────────────────
  btnCapture.addEventListener('click', async () => {
    if (!activeTab) return;

    btnCapture.disabled = true;
    btnCapture.classList.add('flash');
    setTimeout(() => btnCapture.classList.remove('flash'), 350);

    try {
      if (captureMode === 'viewport') {
        const resp = await chrome.runtime.sendMessage({
          type: 'CAPTURE_VIEWPORT',
          tabId: activeTab.id,
          meta: { title: activeTab.title, url: activeTab.url }
        });
        if (resp.error) throw new Error(resp.error);
        await syncScreenshots();
        renderGallery();
        updateExportButtons();
        showToast(`📸 Screenshot #${screenshots.length} salvato`);

      } else {
        // Crop mode — inject crop overlay via content script
        showToast('Seleziona un\'area…');
        await chrome.scripting.executeScript({
          target: { tabId: activeTab.id },
          files: ['content.js']
        }).catch(() => {}); // already injected is fine

        const resp = await chrome.tabs.sendMessage(activeTab.id, {
          type: 'START_CROP'
        });

        if (resp?.cancelled) {
          showToast('Selezione annullata');
        } else if (resp?.error) {
          showToast('Errore: ' + resp.error, true);
        } else {
          await syncScreenshots();
          renderGallery();
          updateExportButtons();
          showToast(`✂️ Screenshot #${screenshots.length} ritagliato`);
        }
      }
    } catch (e) {
      showToast('Errore cattura: ' + e.message, true);
    } finally {
      btnCapture.disabled = false;
    }
  });

  // ── Gallery ───────────────────────────────────────────────────────────────
  async function syncScreenshots() {
    if (!activeTab) return;
    const resp = await chrome.runtime.sendMessage({
      type: 'GET_SCREENSHOTS',
      tabId: activeTab.id
    });
    screenshots = resp.screenshots || [];
  }

  function renderGallery() {
    const count = screenshots.length;
    countBadge.textContent = count;
    countBadge.className = 'count-badge' + (count > 0 ? ' has-items' : '');

    if (count === 0) {
      screensEmpty.style.display = 'flex';
      screensGrid.style.display = 'none';
      return;
    }

    screensEmpty.style.display = 'none';
    screensGrid.style.display = 'grid';
    screensGrid.innerHTML = '';

    screenshots.forEach((s, i) => {
      const thumb = document.createElement('div');
      thumb.className = 'screenshot-thumb';

      const img = document.createElement('img');
      img.src = s.dataUrl;
      img.alt = s.title;
      img.addEventListener('click', () => openPreview(s.dataUrl));

      const overlay = document.createElement('div');
      overlay.className = 'thumb-overlay';

      const delBtn = document.createElement('button');
      delBtn.className = 'thumb-del';
      delBtn.title = 'Elimina';
      delBtn.innerHTML = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>`;
      delBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        deleteScreenshot(i);
      });

      overlay.appendChild(delBtn);

      const numLabel = document.createElement('span');
      numLabel.className = 'thumb-num';
      numLabel.textContent = i + 1;

      thumb.appendChild(img);
      thumb.appendChild(overlay);
      thumb.appendChild(numLabel);
      screensGrid.appendChild(thumb);
    });
  }

  async function deleteScreenshot(index) {
    await chrome.runtime.sendMessage({
      type: 'DELETE_SCREENSHOT',
      tabId: activeTab.id,
      index
    });
    await syncScreenshots();
    renderGallery();
    updateExportButtons();
    showToast('Screenshot eliminato');
  }

  function openPreview(dataUrl) {
    previewImg.src = dataUrl;
    previewOverlay.classList.add('open');
  }

  previewOverlay.addEventListener('click', () => previewOverlay.classList.remove('open'));
  previewImg.addEventListener('click', e => e.stopPropagation());

  function updateExportButtons() {
    const has = screenshots.length > 0;
    btnPdf.disabled = !has;
    btnClear.disabled = !has;
    btnAi.disabled = !has;
  }

  // ── PDF Download ──────────────────────────────────────────────────────────
  btnPdf.addEventListener('click', async () => {
    if (screenshots.length === 0) return;
    setStatus('Generazione PDF…', true);
    try {
      const pdfBytes = await buildPDF(screenshots);
      downloadBlob(pdfBytes, 'StudySnap_' + datestamp() + '.pdf', 'application/pdf');
      setStatus('PDF pronto!', false, true);
      setTimeout(() => hideStatus(), 2500);
    } catch (e) {
      setStatus('Errore PDF: ' + e.message, false, false, true);
    }
  });

  // ── Build PDF (jsPDF) ─────────────────────────────────────────────────────
  async function buildPDF(shots) {
    const { jsPDF } = window.jspdf;
    const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });

    const PW = 210; // A4 width mm
    const PH = 297; // A4 height mm
    const MARGIN = 10;
    const HEADER_H = 14;
    const FOOTER_H = 8;
    const usableW = PW - MARGIN * 2;
    const usableH = PH - MARGIN * 2 - HEADER_H - FOOTER_H;

    const settings = await loadSettings();

    for (let i = 0; i < shots.length; i++) {
      if (i > 0) doc.addPage();

      // Header
      doc.setFillColor(10, 10, 10);
      doc.rect(0, 0, PW, HEADER_H, 'F');
      doc.setTextColor(255, 255, 255);
      doc.setFontSize(9);
      doc.setFont('helvetica', 'bold');
      doc.text('StudySnap', MARGIN, 8.5);
      const subtitle = (settings.subject ? settings.subject + ' · ' : '') + formatDate(shots[i].timestamp);
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(7.5);
      doc.setTextColor(200, 200, 200);
      doc.text(subtitle, PW - MARGIN, 8.5, { align: 'right' });

      // Image — fit within usable area, maintain aspect ratio
      const imgData = shots[i].dataUrl;
      const dims = await getImageDimensions(imgData);
      const scale = Math.min(usableW / dims.w, usableH / dims.h);
      const imgW = dims.w * scale;
      const imgH = dims.h * scale;
      const imgX = MARGIN + (usableW - imgW) / 2;
      const imgY = MARGIN + HEADER_H;

      doc.addImage(imgData, 'PNG', imgX, imgY, imgW, imgH);

      // Source URL (small)
      if (shots[i].url) {
        doc.setFontSize(6.5);
        doc.setTextColor(150, 150, 150);
        doc.setFont('helvetica', 'normal');
        const url = shots[i].url.length > 80 ? shots[i].url.slice(0, 77) + '…' : shots[i].url;
        doc.text(url, MARGIN, PH - MARGIN - FOOTER_H + 4);
      }

      // Footer
      doc.setFontSize(7);
      doc.setTextColor(180, 180, 180);
      doc.text(`${i + 1} / ${shots.length}`, PW - MARGIN, PH - MARGIN - FOOTER_H + 4, { align: 'right' });
    }

    // Cover page prepend — title
    doc.insertPage(1);
    doc.setFillColor(10, 10, 10);
    doc.rect(0, 0, PW, PH, 'F');
    doc.setTextColor(255, 255, 255);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(28);
    doc.text('StudySnap', PW / 2, PH / 2 - 18, { align: 'center' });
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(12);
    doc.setTextColor(180, 180, 180);
    if (settings.subject) doc.text(settings.subject, PW / 2, PH / 2 - 2, { align: 'center' });
    doc.setFontSize(9);
    doc.setTextColor(120, 120, 120);
    doc.text(`${shots.length} screenshot · ${formatDate(Date.now())}`, PW / 2, PH / 2 + 12, { align: 'center' });

    return doc.output('arraybuffer');
  }

  function getImageDimensions(dataUrl) {
    return new Promise((resolve) => {
      const img = new Image();
      img.onload = () => resolve({ w: img.width, h: img.height });
      img.src = dataUrl;
    });
  }

  // ── AI Summary Modal ──────────────────────────────────────────────────────
  btnAi.addEventListener('click', async () => {
    const key = await getStoredKey();
    if (!key) {
      showToast('Aggiungi prima la tua API key nelle impostazioni', true);
      return;
    }
    if (screenshots.length === 0) return;
    openModal();
  });

  styleOpts.forEach(opt => {
    opt.addEventListener('click', () => {
      styleOpts.forEach(o => o.classList.remove('selected'));
      opt.classList.add('selected');
      selectedStyle = opt.dataset.style;
      customStyleWrap.style.display = selectedStyle === 'custom' ? 'flex' : 'none';
    });
  });

  function openModal()  { modalOverlay.classList.add('open'); }
  function closeModal() { modalOverlay.classList.remove('open'); }

  modalClose.addEventListener('click', closeModal);
  modalCancel.addEventListener('click', closeModal);
  modalOverlay.addEventListener('click', e => { if (e.target === modalOverlay) closeModal(); });

  modalConfirm.addEventListener('click', async () => {
    closeModal();
    await runAISummary();
  });

  // ── AI Summary ────────────────────────────────────────────────────────────
  async function runAISummary() {
    const settings = await loadSettings();
    if (!settings.apiKey) {
      showToast('API key mancante', true);
      return;
    }

    setStatus('Costruzione PDF…', true);

    let pdfBase64;
    try {
      const pdfBytes = await buildPDF(screenshots);
      pdfBase64 = arrayBufferToBase64(pdfBytes);
    } catch (e) {
      setStatus('Errore PDF: ' + e.message, false, false, true);
      return;
    }

    setStatus('Invio a ChatGPT…', true);

    const style = selectedStyle === 'custom'
      ? (customStyleInput.value.trim() || 'schematico con punti elenco')
      : selectedStyle;

    const prompt = buildPrompt(style, settings);

    try {
      const result = await callOpenAI(settings.apiKey, settings.model, prompt, pdfBase64, screenshots);
      setStatus('Generazione PDF finale…', true);

      // Build result PDF with text
      const resultPdfBytes = await buildResultPDF(result, settings, screenshots);

      setStatus('', false);
      hideStatus();

      // Offer downloads
      downloadBlob(resultPdfBytes, 'StudySnap_AI_' + datestamp() + '.pdf', 'application/pdf');
      showToast('✅ Riassunto AI pronto — PDF scaricato!');

    } catch (e) {
      setStatus('Errore AI: ' + e.message, false, false, true);
    }
  }

  // ── Prompt Engineering ────────────────────────────────────────────────────
  function buildPrompt(style, settings) {
    const styleDefs = {
      schematico: `Formato SCHEMATICO: usa titoli H1/H2/H3 ben gerarchizzati, punti elenco concisi, tabelle per confronti, box evidenziati per definizioni chiave e formule. Ogni sezione deve essere autonoma e scansionabile.`,
      discorsivo: `Formato DISCORSIVO: paragrafi narrativi fluenti, connettivi logici espliciti (tuttavia, dunque, pertanto), linguaggio da libro di testo universitario. Include introduzione e conclusione. Evita bullet-point.`,
      flashcard: `Formato FLASHCARD: genera coppie DOMANDA → RISPOSTA. La domanda deve essere chiara e diretta. La risposta concisa ma completa. Raggruppa per argomento. Includi almeno 1 flashcard per ogni concetto chiave identificato.`,
      mappa: `Formato MAPPA MENTALE TESTUALE: struttura gerarchica con indentazione. Nodo centrale → rami principali → sotto-rami → foglie. Usa simboli ▶ per i rami, ◦ per i sotto-rami, · per le foglie. Mantieni max 5-7 parole per nodo.`,
      slides: `Formato SLIDE-STYLE: ogni "slide" ha un TITOLO in maiuscolo, poi 3-5 bullet point di max 15 parole ciascuno. Includi una slide di apertura (overview) e una di chiusura (takeaways). Separale con ───.`,
    };

    const styleInstruction = styleDefs[style] || `Formato personalizzato: ${style}`;
    const lang = settings.language || 'italiano';
    const subject = settings.subject ? `La materia è: **${settings.subject}**.` : '';
    const notes = settings.notes ? `Note dello studente: "${settings.notes}".` : '';

    return `Sei un tutor universitario esperto nell'ottimizzare i materiali di studio.

Ti vengono fornite immagini di screenshot di materiale didattico (appunti, slide, libri, paper, risorse online). ${subject}

${notes}

IL TUO COMPITO:
1. Analizza attentamente TUTTE le immagini fornite in sequenza
2. Identifica i concetti chiave, le definizioni, le formule, gli esempi e le relazioni tra i concetti
3. Produci un riassunto completo e studiabile in **${lang}**

STILE RICHIESTO:
${styleInstruction}

REGOLE QUALITÀ:
• Non inventare nulla — basa il riassunto SOLO su ciò che vedi nelle immagini
• Se un'immagine è illeggibile o irrilevante, segnalalo brevemente e prosegui
• Mantieni terminologia tecnica precisa e corretta
• Evidenzia con [!] le formule, teoremi, o definizioni fondamentali
• Se noti connessioni tra i concetti delle diverse immagini, esplicitale
• Concludi sempre con una sezione "📌 Concetti chiave da ricordare" — max 7 punti

Inizia direttamente con il riassunto, senza preamboli.`;
  }

  // ── OpenAI API call ───────────────────────────────────────────────────────
  async function callOpenAI(apiKey, model, prompt, pdfBase64, shots) {
    // Send images directly (vision) — more reliable than PDF for gpt-4o
    const imageMessages = shots.map(s => ({
      type: 'image_url',
      image_url: { url: s.dataUrl, detail: 'high' }
    }));

    const body = {
      model: model || 'gpt-4o',
      max_tokens: 4096,
      messages: [
        {
          role: 'user',
          content: [
            { type: 'text', text: prompt },
            ...imageMessages
          ]
        }
      ]
    };

    const resp = await fetch('https://api.openai.com/v1/chat/completions', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${apiKey}`
      },
      body: JSON.stringify(body)
    });

    if (!resp.ok) {
      const err = await resp.json().catch(() => ({}));
      const msg = err.error?.message || `HTTP ${resp.status}`;
      throw new Error(msg);
    }

    const data = await resp.json();
    return data.choices?.[0]?.message?.content || '';
  }

  // ── Result PDF ────────────────────────────────────────────────────────────
  async function buildResultPDF(markdownText, settings, shots) {
    const { jsPDF } = window.jspdf;
    const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });

    const PW = 210; const PH = 297;
    const MARGIN = 15;
    const usableW = PW - MARGIN * 2;
    let y = MARGIN;

    function checkPageBreak(needed = 6) {
      if (y + needed > PH - MARGIN) {
        doc.addPage();
        y = MARGIN + 8;
        // Page header stripe
        doc.setFillColor(10, 10, 10);
        doc.rect(0, 0, PW, 8, 'F');
        doc.setTextColor(200, 200, 200);
        doc.setFontSize(7); doc.setFont('helvetica', 'normal');
        doc.text('StudySnap AI Summary' + (settings.subject ? ' · ' + settings.subject : ''), MARGIN, 5.5);
      }
    }

    // Cover
    doc.setFillColor(10, 10, 10);
    doc.rect(0, 0, PW, PH, 'F');
    doc.setTextColor(255, 255, 255);
    doc.setFont('helvetica', 'bold'); doc.setFontSize(30);
    doc.text('StudySnap', PW / 2, PH / 2 - 24, { align: 'center' });
    doc.setFont('helvetica', 'normal'); doc.setFontSize(13);
    doc.setTextColor(180, 180, 180);
    doc.text('Riassunto AI', PW / 2, PH / 2 - 10, { align: 'center' });
    if (settings.subject) {
      doc.setFontSize(11); doc.setTextColor(140, 140, 140);
      doc.text(settings.subject, PW / 2, PH / 2 + 4, { align: 'center' });
    }
    doc.setFontSize(9); doc.setTextColor(100, 100, 100);
    doc.text(`${shots.length} screenshot · ${formatDate(Date.now())}`, PW / 2, PH / 2 + 18, { align: 'center' });
    doc.setFontSize(8); doc.setTextColor(80, 80, 80);
    doc.text(`Stile: ${selectedStyle}`, PW / 2, PH / 2 + 26, { align: 'center' });

    // Content page
    doc.addPage();
    doc.setFillColor(10, 10, 10);
    doc.rect(0, 0, PW, 8, 'F');
    doc.setTextColor(200, 200, 200);
    doc.setFontSize(7); doc.setFont('helvetica', 'normal');
    doc.text('StudySnap AI Summary' + (settings.subject ? ' · ' + settings.subject : ''), MARGIN, 5.5);
    y = 16;

    const lines = markdownText.split('\n');

    for (const rawLine of lines) {
      const line = rawLine.trimEnd();

      // H1 ── # Title
      if (/^# /.test(line)) {
        checkPageBreak(10);
        const text = line.replace(/^# /, '');
        doc.setFillColor(10, 10, 10);
        doc.rect(MARGIN - 3, y - 4, usableW + 6, 10, 'F');
        doc.setTextColor(255, 255, 255);
        doc.setFont('helvetica', 'bold'); doc.setFontSize(13);
        doc.text(text, MARGIN, y + 2);
        y += 12;
        continue;
      }

      // H2 ── ## Title
      if (/^## /.test(line)) {
        checkPageBreak(9);
        const text = line.replace(/^## /, '');
        y += 3;
        doc.setDrawColor(10, 10, 10);
        doc.setLineWidth(0.8);
        doc.line(MARGIN, y - 1, MARGIN + usableW, y - 1);
        doc.setTextColor(10, 10, 10);
        doc.setFont('helvetica', 'bold'); doc.setFontSize(11);
        doc.text(text, MARGIN, y + 4);
        y += 9;
        continue;
      }

      // H3 ── ### Title
      if (/^### /.test(line)) {
        checkPageBreak(7);
        const text = line.replace(/^### /, '');
        y += 1;
        doc.setTextColor(40, 40, 40);
        doc.setFont('helvetica', 'bold'); doc.setFontSize(10);
        doc.text(text, MARGIN, y + 4);
        y += 7;
        continue;
      }

      // HR separator ───
      if (/^─{3,}/.test(line) || /^---/.test(line) || /^═{3,}/.test(line)) {
        checkPageBreak(5);
        doc.setDrawColor(200, 200, 200);
        doc.setLineWidth(0.4);
        doc.line(MARGIN, y, MARGIN + usableW, y);
        y += 5;
        continue;
      }

      // Bullet • ◦ · ▶ or - or *
      if (/^[•◦·▶\-\*]\s/.test(line) || /^\s+[•◦·▶\-\*]\s/.test(line)) {
        const indent = (line.match(/^\s+/) || [''])[0].length;
        const text = line.replace(/^\s*[•◦·▶\-\*]\s/, '');
        const x = MARGIN + indent * 1.5 + 3;
        const bulletX = MARGIN + indent * 1.5;
        checkPageBreak(5);
        doc.setFillColor(10, 10, 10);
        doc.circle(bulletX + 0.5, y + 0.5, 0.8, 'F');
        doc.setTextColor(30, 30, 30);
        doc.setFont('helvetica', 'normal'); doc.setFontSize(9.5);
        const wrapped = doc.splitTextToSize(text, usableW - indent * 1.5 - 5);
        doc.text(wrapped, x, y + 2);
        y += wrapped.length * 5 + 1;
        continue;
      }

      // Flashcard Q → A
      if (/^[QD][:：]/.test(line) || /^(DOMANDA|QUESTION)[:：]/i.test(line)) {
        checkPageBreak(7);
        const text = line.replace(/^[QDqd][:：]\s*/, '').replace(/^(DOMANDA|QUESTION)[:：]\s*/i, '');
        doc.setFillColor(245, 245, 243);
        doc.roundedRect(MARGIN, y - 2, usableW, 8, 1.5, 1.5, 'F');
        doc.setTextColor(10, 10, 10);
        doc.setFont('helvetica', 'bold'); doc.setFontSize(9);
        doc.text('Q:', MARGIN + 2, y + 3.5);
        doc.setFont('helvetica', 'normal');
        const wrapped = doc.splitTextToSize(text, usableW - 12);
        doc.text(wrapped, MARGIN + 9, y + 3.5);
        y += wrapped.length * 5 + 4;
        continue;
      }

      // Key highlight [!]
      if (/\[!\]/.test(line)) {
        checkPageBreak(7);
        const text = line.replace(/\[!\]\s*/g, '');
        doc.setFillColor(255, 248, 230);
        doc.setDrawColor(245, 180, 60);
        doc.setLineWidth(0.3);
        doc.roundedRect(MARGIN, y - 1, usableW, 7, 1, 1, 'FD');
        doc.setTextColor(100, 60, 0);
        doc.setFont('helvetica', 'bold'); doc.setFontSize(9);
        doc.text('★', MARGIN + 2, y + 3.5);
        doc.setFont('helvetica', 'normal');
        const wrapped = doc.splitTextToSize(text, usableW - 10);
        doc.text(wrapped, MARGIN + 8, y + 3.5);
        y += wrapped.length * 5 + 3;
        continue;
      }

      // Empty line
      if (line.trim() === '') {
        y += 3;
        continue;
      }

      // Slide title (ALL CAPS line, not too long)
      if (/^[A-ZÀÈÉÌÒÙA-Z\s\d]{6,}$/.test(line.trim()) && line.trim().length < 60) {
        checkPageBreak(8);
        y += 2;
        doc.setTextColor(10, 10, 10);
        doc.setFont('helvetica', 'bold'); doc.setFontSize(10.5);
        doc.text(line.trim(), MARGIN, y + 3);
        y += 8;
        continue;
      }

      // Normal paragraph
      checkPageBreak(5);
      doc.setTextColor(30, 30, 30);
      doc.setFont('helvetica', 'normal'); doc.setFontSize(9.5);
      const cleanLine = line.replace(/\*\*(.*?)\*\*/g, '$1').replace(/\*(.*?)\*/g, '$1').replace(/`(.*?)`/g, '$1');
      const wrapped = doc.splitTextToSize(cleanLine, usableW);
      doc.text(wrapped, MARGIN, y + 2);
      y += wrapped.length * 5 + 1;
    }

    // Page numbers
    const totalPages = doc.getNumberOfPages();
    for (let i = 2; i <= totalPages; i++) {
      doc.setPage(i);
      doc.setFontSize(7.5); doc.setFont('helvetica', 'normal');
      doc.setTextColor(180, 180, 180);
      doc.text(`${i - 1} / ${totalPages - 1}`, PW - MARGIN, PH - 6, { align: 'right' });
    }

    return doc.output('arraybuffer');
  }

  // ── Clear session ─────────────────────────────────────────────────────────
  btnClear.addEventListener('click', async () => {
    if (!confirm('Vuoi eliminare tutti gli screenshot della sessione?')) return;
    await chrome.runtime.sendMessage({ type: 'CLEAR_SESSION', tabId: activeTab.id });
    screenshots = [];
    renderGallery();
    updateExportButtons();
    showToast('Sessione svuotata');
  });

  // ── Settings ──────────────────────────────────────────────────────────────
  async function loadSettings() {
    const data = await chrome.storage.local.get(['apiKey', 'model', 'language', 'subject', 'notes']);
    if (apiKeyInput && data.apiKey) apiKeyInput.value = data.apiKey;
    if (modelSelect && data.model) modelSelect.value = data.model;
    if (langSelect && data.language) langSelect.value = data.language;
    if (subjectInput && data.subject) subjectInput.value = data.subject;
    if (notesInput && data.notes) notesInput.value = data.notes;
    updateKeyStatus(!!data.apiKey);
    return {
      apiKey: data.apiKey || '',
      model: data.model || 'gpt-4o',
      language: data.language || 'italiano',
      subject: data.subject || '',
      notes: data.notes || ''
    };
  }

  async function getStoredKey() {
    const data = await chrome.storage.local.get('apiKey');
    return data.apiKey || '';
  }

  saveBtn?.addEventListener('click', async () => {
    const key = apiKeyInput.value.trim();
    if (key && !key.startsWith('sk-')) {
      showToast('La chiave deve iniziare con sk-', true);
      return;
    }
    await chrome.storage.local.set({
      apiKey: key,
      model: modelSelect.value,
      language: langSelect.value,
      subject: subjectInput.value.trim(),
      notes: notesInput.value.trim()
    });
    updateKeyStatus(!!key);
    checkKeyBanner();
    showToast('✅ Impostazioni salvate');
  });

  keyToggle?.addEventListener('click', () => {
    const isPass = apiKeyInput.type === 'password';
    apiKeyInput.type = isPass ? 'text' : 'password';
    keyToggle.textContent = isPass ? 'Nascondi' : 'Mostra';
  });

  function updateKeyStatus(hasKey) {
    if (!keyDot || !keyStatusText) return;
    if (hasKey) {
      keyDot.classList.add('ok');
      keyStatusText.textContent = 'Chiave configurata';
    } else {
      keyDot.classList.remove('ok');
      keyStatusText.textContent = 'Nessuna chiave salvata';
    }
  }

  async function checkKeyBanner() {
    const key = await getStoredKey();
    if (!key) {
      noKeyBanner?.classList.add('visible');
    } else {
      noKeyBanner?.classList.remove('visible');
    }
  }

  // ── Status bar ────────────────────────────────────────────────────────────
  function setStatus(msg, loading = false, done = false, error = false) {
    statusBar.classList.add('visible');
    statusSpinner.style.display = loading ? 'block' : 'none';
    statusText.textContent = msg;
    statusText.className = done ? 'status-done' : error ? 'status-err' : '';
  }
  function hideStatus() {
    statusBar.classList.remove('visible');
  }

  // ── Toast ─────────────────────────────────────────────────────────────────
  let toastTimer;
  function showToast(msg, isError = false) {
    toastEl.textContent = msg;
    toastEl.style.background = isError ? 'var(--red)' : 'var(--text)';
    toastEl.classList.add('visible');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => toastEl.classList.remove('visible'), 2500);
  }

  // ── Utils ─────────────────────────────────────────────────────────────────
  function downloadBlob(arrayBuffer, filename, mime) {
    const blob = new Blob([arrayBuffer], { type: mime });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url; a.download = filename;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  function arrayBufferToBase64(buffer) {
    let binary = '';
    const bytes = new Uint8Array(buffer);
    for (let i = 0; i < bytes.byteLength; i++) binary += String.fromCharCode(bytes[i]);
    return btoa(binary);
  }

  function datestamp() {
    const d = new Date();
    return `${d.getFullYear()}${String(d.getMonth()+1).padStart(2,'0')}${String(d.getDate()).padStart(2,'0')}_${String(d.getHours()).padStart(2,'0')}${String(d.getMinutes()).padStart(2,'0')}`;
  }

  function formatDate(ts) {
    return new Date(ts).toLocaleDateString('it-IT', { day:'2-digit', month:'short', year:'numeric', hour:'2-digit', minute:'2-digit' });
  }

  // ── Start ─────────────────────────────────────────────────────────────────
  init();

})();
