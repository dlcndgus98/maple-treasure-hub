// 브라우저 화면 공유(getDisplayMedia) + Tesseract.js 한국어 실시간 OCR 모듈

const ROI_STORAGE_KEY = 'maple_treasure_roi_v1';

export const DEFAULT_OCR_CONFIG = {
  goldKeywords: ['골드 트레져', '폴로', '프리토', '골드 박스', '트레져 박스', '트레저', '보물을 발견'],
  diamondKeywords: ['다이아 트레져', '에스페시아', '다이아 박스', '다이아몬드'],
  cooldownSec: 45,
  threshold: 135,
};

const DEFAULT_ROI = { x: 0.01, y: 0.68, w: 0.36, h: 0.25 };

function loadSavedRoi() {
  try {
    const raw = localStorage.getItem(ROI_STORAGE_KEY);
    if (!raw) return { ...DEFAULT_ROI };
    const parsed = JSON.parse(raw);
    if (
      typeof parsed.x === 'number' &&
      typeof parsed.y === 'number' &&
      typeof parsed.w === 'number' &&
      typeof parsed.h === 'number' &&
      parsed.w > 0.02 &&
      parsed.h > 0.02
    ) {
      return parsed;
    }
  } catch {
    // ignore
  }
  return { ...DEFAULT_ROI };
}

function saveRoi(roi) {
  try {
    localStorage.setItem(ROI_STORAGE_KEY, JSON.stringify(roi));
  } catch {
    // ignore
  }
}

const GRADE_PATTERNS = [
  { grade: 'legendary', words: ['레전드리', '레전더리', 'legendary'] },
  { grade: 'unique', words: ['유니크', 'unique'] },
  { grade: 'epic', words: ['에픽', 'epic'] },
  { grade: 'rare', words: ['레어', 'rare'] },
];

export function detectGradeFromText(text) {
  if (!text) return null;
  const compact = text.replace(/\s+/g, '').toLowerCase();
  for (const item of GRADE_PATTERNS) {
    for (const w of item.words) {
      if (compact.includes(w)) {
        return item.grade;
      }
    }
  }
  return null;
}

export function extractExpFromText(text) {
  if (!text) return 0;
  // 예: "경험치를 15,600,000,000 얻었습니다" 또는 "경험치 +39,000,000,000"
  const matches = [...text.matchAll(/경험치[^\d]{0,12}([\d,.\s]{4,24})/g)];
  let best = 0;
  for (const m of matches) {
    const digits = (m[1] || '').replace(/[^\d]/g, '');
    const num = Number(digits);
    // 보석 경험치는 보통 수억~수백조 단위 (일반 몹 한 마리 경험치 수백만과 구분하기 위해 1억 이상 우선)
    if (Number.isFinite(num) && num >= 100000000 && num > best) {
      best = num;
    }
  }
  return best;
}

export function extractRemainingCountFromText(text) {
  if (!text) return null;
  // 예: "남은 횟수: 5회", "남은 보물 발견 횟수 5", "5회 남았습니다"
  const patterns = [
    /남은[^\d]{0,12}(\d{1,2})\s*(?:회|번)/,
    /(\d{1,2})\s*(?:회|번)\s*남/,
  ];
  for (const re of patterns) {
    const m = text.match(re);
    if (m) {
      const n = Number(m[1]);
      if (Number.isInteger(n) && n >= 0 && n <= 15) return n;
    }
  }
  return null;
}

export function extractCurrentFractionFromText(text) {
  if (!text) return null;
  // 예: "(5/10)" 또는 "5 / 15"
  const m = text.match(/(\d{1,2})\s*\/\s*(10|15)\b/);
  if (!m) return null;
  const cur = Number(m[1]);
  const cap = Number(m[2]);
  if (Number.isInteger(cur) && cur >= 0 && cur <= cap) {
    return { current: cur, max: cap };
  }
  return null;
}

export function parseTreasureText(text, config = DEFAULT_OCR_CONFIG) {
  if (!text) return null;
  const normalized = text.replace(/\s+/g, ' ').trim();
  if (!normalized) return null;
  const compact = normalized.replace(/\s+/g, '').toLowerCase();
  const detectedGrade = detectGradeFromText(normalized) || 'rare';
  const detectedExp = extractExpFromText(normalized);
  const remainingCount = extractRemainingCountFromText(normalized);
  const fraction = extractCurrentFractionFromText(normalized);

  for (const kw of config.diamondKeywords) {
    const cleanKw = kw.replace(/\s+/g, '').toLowerCase();
    if (cleanKw && compact.includes(cleanKw)) {
      return {
        type: 'diamond',
        grade: detectedGrade,
        detectedExp,
        remainingCount,
        fraction,
        matchedKeyword: kw,
        rawText: normalized,
      };
    }
  }

  for (const kw of config.goldKeywords) {
    const cleanKw = kw.replace(/\s+/g, '').toLowerCase();
    if (cleanKw && compact.includes(cleanKw)) {
      return {
        type: 'gold',
        grade: detectedGrade,
        detectedExp,
        remainingCount,
        fraction,
        matchedKeyword: kw,
        rawText: normalized,
      };
    }
  }

  return null;
}

async function ensureTesseractLoaded() {
  if (window.Tesseract) return window.Tesseract;
  return new Promise((resolve, reject) => {
    const script = document.createElement('script');
    script.src = 'https://cdn.jsdelivr.net/npm/tesseract.js@5/dist/tesseract.min.js';
    script.async = true;
    script.onload = () => {
      if (window.Tesseract) resolve(window.Tesseract);
      else reject(new Error('Tesseract.js 로드에 실패했습니다.'));
    };
    script.onerror = () => reject(new Error('OCR 엔진(Tesseract.js) 다운로드에 실패했습니다.'));
    document.head.appendChild(script);
  });
}

export class ScreenOcrEngine {
  constructor({ videoEl, overlayCanvas, preprocessCanvas, onStatus, onText, onDetect, getConfig }) {
    this.videoEl = videoEl;
    this.overlayCanvas = overlayCanvas;
    this.preprocessCanvas = preprocessCanvas;
    this.onStatus = onStatus;
    this.onText = onText;
    this.onDetect = onDetect;
    this.getConfig = getConfig;

    this.stream = null;
    this.worker = null;
    this.timerId = null;
    this.isScanning = false;
    this.isRunning = false;

    this.roi = loadSavedRoi();
    this.isDragging = false;
    this.dragStart = null;

    this.lastTriggeredAt = 0;
    this.lastMatchedSig = '';

    this._bindRoiEvents();
  }

  _bindRoiEvents() {
    const canvas = this.overlayCanvas;

    const getRelPos = (e) => {
      const rect = canvas.getBoundingClientRect();
      return {
        x: Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width)),
        y: Math.max(0, Math.min(1, (e.clientY - rect.top) / rect.height)),
      };
    };

    canvas.addEventListener('pointerdown', (e) => {
      if (!this.isRunning) return;
      this.isDragging = true;
      this.dragStart = getRelPos(e);
      canvas.setPointerCapture(e.pointerId);
    });

    canvas.addEventListener('pointermove', (e) => {
      if (!this.isDragging || !this.dragStart) return;
      const cur = getRelPos(e);
      this.roi = {
        x: Math.min(this.dragStart.x, cur.x),
        y: Math.min(this.dragStart.y, cur.y),
        w: Math.max(0.03, Math.abs(cur.x - this.dragStart.x)),
        h: Math.max(0.03, Math.abs(cur.y - this.dragStart.y)),
      };
      this.drawOverlay();
    });

    const endDrag = () => {
      if (!this.isDragging) return;
      this.isDragging = false;
      this.dragStart = null;
      saveRoi(this.roi);
      this.drawOverlay();
    };

    canvas.addEventListener('pointerup', endDrag);
    canvas.addEventListener('pointercancel', endDrag);
  }

  resetRoi() {
    this.roi = { ...DEFAULT_ROI };
    saveRoi(this.roi);
    this.drawOverlay();
  }

  drawOverlay() {
    const canvas = this.overlayCanvas;
    const rect = canvas.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    if (canvas.width !== Math.round(rect.width) || canvas.height !== Math.round(rect.height)) {
      canvas.width = Math.round(rect.width);
      canvas.height = Math.round(rect.height);
    }
    const ctx = canvas.getContext('2d');
    ctx.clearRect(0, 0, canvas.width, canvas.height);

    const rx = this.roi.x * canvas.width;
    const ry = this.roi.y * canvas.height;
    const rw = this.roi.w * canvas.width;
    const rh = this.roi.h * canvas.height;

    // 어두운 마스크
    ctx.fillStyle = 'rgba(0, 0, 0, 0.45)';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.clearRect(rx, ry, rw, rh);

    // 선택 영역 테두리
    ctx.strokeStyle = '#38BDF8';
    ctx.lineWidth = 2;
    ctx.strokeRect(rx, ry, rw, rh);

    ctx.fillStyle = 'rgba(56, 189, 248, 0.9)';
    ctx.font = '600 12px Pretendard, sans-serif';
    ctx.fillText('채팅창 OCR 인식 영역', rx + 6, Math.max(16, ry - 6));
  }

  async start() {
    if (!navigator.mediaDevices || !navigator.mediaDevices.getDisplayMedia) {
      throw new Error('현재 브라우저에서는 화면 공유 API를 지원하지 않습니다. PC 크롬 또는 엣지를 사용해 주세요.');
    }

    this.onStatus('loading', '메이플 창 선택 대기...');
    this.stream = await navigator.mediaDevices.getDisplayMedia({
      video: {
        displaySurface: 'window',
        frameRate: { ideal: 5, max: 15 },
      },
      audio: false,
      preferCurrentTab: false,
      selfBrowserSurface: 'exclude',
      surfaceSwitching: 'include',
    });

    this.videoEl.srcObject = this.stream;
    await this.videoEl.play();

    const [track] = this.stream.getVideoTracks();
    track.addEventListener('ended', () => {
      this.stop();
    });

    this.isRunning = true;
    this.drawOverlay();
    await this._ensureWorker();

    this.onStatus('active', '자동 스캔 중');
    this.drawOverlay();
    this.timerId = window.setInterval(() => this._scanOnce(), 2000);
    this._scanOnce();
  }

  async _ensureWorker() {
    if (this.worker) return this.worker;
    this.onStatus('loading', '한국어 OCR 모델 준비 중...');
    const Tesseract = await ensureTesseractLoaded();
    this.worker = await Tesseract.createWorker('kor', 1, {
      logger: (m) => {
        if (m.status === 'loading language traineddata' && typeof m.progress === 'number') {
          this.onStatus('loading', `한국어 모델 로딩 ${Math.round(m.progress * 100)}%`);
        }
      },
    });
    return this.worker;
  }

  _preprocessSource(source, sx, sy, sw, sh) {
    const config = this.getConfig();
    const threshold = Number(config.threshold) || 135;
    const scale = sw < 420 ? 2 : 1.5;
    const targetW = Math.min(1100, Math.max(120, Math.round(sw * scale)));
    const targetH = Math.min(480, Math.max(48, Math.round(sh * scale)));

    this.preprocessCanvas.width = targetW;
    this.preprocessCanvas.height = targetH;
    const ctx = this.preprocessCanvas.getContext('2d', { willReadFrequently: true });
    ctx.imageSmoothingEnabled = true;
    ctx.drawImage(source, sx, sy, sw, sh, 0, 0, targetW, targetH);

    const imgData = ctx.getImageData(0, 0, targetW, targetH);
    const d = imgData.data;
    // 배경이 밝은 이미지인지 어두운 메이플 채팅창인지 자동 감지
    let brightPixels = 0;
    const totalPixels = d.length / 4;
    for (let i = 0; i < d.length; i += 4) {
      const lum = 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2];
      if (lum > 150) brightPixels += 1;
    }
    const isDarkBg = brightPixels / totalPixels < 0.55;

    for (let i = 0; i < d.length; i += 4) {
      const lum = 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2];
      const v = isDarkBg ? (lum > threshold ? 0 : 255) : (lum > threshold ? 255 : 0);
      d[i] = v;
      d[i + 1] = v;
      d[i + 2] = v;
    }
    ctx.putImageData(imgData, 0, 0);
  }

  /**
   * 실제 이미지(스크린샷 파일, Ctrl+V 붙여넣기, 합성 메이플 채팅창)를
   * 실시간 파이프라인과 100% 동일한 전처리 + Tesseract.js 한국어 OCR로 검증합니다.
   */
  async testImageSource(source, width, height) {
    const prevRunning = this.isRunning;
    try {
      await this._ensureWorker();
      this.onStatus('loading', '실제 OCR 분석 중...');
      this._preprocessSource(source, 0, 0, width, height);

      const { data } = await this.worker.recognize(this.preprocessCanvas);
      const text = (data && data.text ? data.text : '').trim();
      const confidence = data && typeof data.confidence === 'number' ? Math.round(data.confidence) : 0;
      this.onText(text ? `[신뢰도 ${confidence}%]\n${text}` : '(텍스트를 인식하지 못했습니다 — 대비 기준값을 조정해 보세요)');

      const match = parseTreasureText(text, this.getConfig());
      if (match) {
        this.onDetect(match);
      }
      return { text, confidence, match };
    } finally {
      this.onStatus(prevRunning ? 'active' : 'idle', prevRunning ? '자동 스캔 중' : '대기 중');
    }
  }

  stop() {
    this.isRunning = false;
    if (this.timerId) {
      clearInterval(this.timerId);
      this.timerId = null;
    }
    if (this.stream) {
      this.stream.getTracks().forEach((t) => t.stop());
      this.stream = null;
    }
    this.videoEl.srcObject = null;
    this.onStatus('idle', '대기 중');
  }

  async _scanOnce() {
    if (!this.isRunning || this.isScanning || !this.worker) return;
    const vw = this.videoEl.videoWidth;
    const vh = this.videoEl.videoHeight;
    if (!vw || !vh) return;

    this.isScanning = true;
    try {
      this.drawOverlay();

      const sx = Math.floor(this.roi.x * vw);
      const sy = Math.floor(this.roi.y * vh);
      const sw = Math.max(20, Math.floor(this.roi.w * vw));
      const sh = Math.max(20, Math.floor(this.roi.h * vh));

      this._preprocessSource(this.videoEl, sx, sy, sw, sh);

      const { data } = await this.worker.recognize(this.preprocessCanvas);
      const text = (data && data.text ? data.text : '').trim();
      this.onText(text || '(감지된 텍스트 없음)');

      this._handleRecognizedText(text);
    } catch (err) {
      this.onText(`스캔 오류: ${err.message}`);
    } finally {
      this.isScanning = false;
    }
  }

  _handleRecognizedText(text) {
    const config = this.getConfig();
    const match = parseTreasureText(text, config);
    if (!match) return;

    const now = Date.now();
    const cooldownMs = Math.max(5, Number(config.cooldownSec) || 45) * 1000;
    const sig = `${match.type}:${match.matchedKeyword}:${match.rawText.slice(0, 28)}`;

    if (now - this.lastTriggeredAt < cooldownMs) {
      return;
    }
    if (sig === this.lastMatchedSig && now - this.lastTriggeredAt < cooldownMs * 2) {
      return;
    }

    this.lastTriggeredAt = now;
    this.lastMatchedSig = sig;
    this.onDetect(match);
  }
}
