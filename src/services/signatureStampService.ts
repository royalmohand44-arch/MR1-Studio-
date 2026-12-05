import { SavedSignatureItem } from '../types/studio';

export interface OfficialStampPreset {
  id: string;
  arText: string;
  enText: string;
  color: string;
}

export const OFFICIAL_STAMP_PRESETS: OfficialStampPreset[] = [
  { id: 'approved', arText: 'مُعتمَد رسمياً', enText: 'APPROVED', color: '#059669' },
  { id: 'confidential', arText: 'سري للغاية', enText: 'CONFIDENTIAL', color: '#dc2626' },
  { id: 'reviewed', arText: 'تمت المراجعة', enText: 'REVIEWED', color: '#2563eb' },
  { id: 'urgent', arText: 'عاجل وهام', enText: 'URGENT', color: '#ea580c' },
  { id: 'completed', arText: 'مكتمل التنفيذ', enText: 'COMPLETED', color: '#0d9488' },
  { id: 'certified', arText: 'نسخة طبق الأصل', enText: 'CERTIFIED COPY', color: '#4f46e5' },
  { id: 'draft', arText: 'مسودة أولية', enText: 'DRAFT', color: '#52525b' },
];

const LOCAL_SIG_KEY = 'mr1-studio-signatures-vault-v1';

export function loadLocalSignatures(): SavedSignatureItem[] {
  try {
    const raw = localStorage.getItem(LOCAL_SIG_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function saveLocalSignatures(items: SavedSignatureItem[]): void {
  try {
    localStorage.setItem(LOCAL_SIG_KEY, JSON.stringify(items));
  } catch {
    // ignore quota warning
  }
}

/**
 * Removes white/light paper background from an uploaded signature photo so ink stays crisp & transparent.
 */
export function processUploadedSignatureImage(
  file: File,
  removeWhiteBg: boolean
): Promise<{ dataUrl: string; width: number; height: number }> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = reject;
    reader.onload = () => {
      const img = new Image();
      img.onerror = reject;
      img.onload = () => {
        const maxDim = 900;
        const scale = Math.min(1, maxDim / Math.max(img.width, img.height));
        const w = Math.max(1, Math.round(img.width * scale));
        const h = Math.max(1, Math.round(img.height * scale));
        const canvas = document.createElement('canvas');
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          reject(new Error('Canvas unavailable'));
          return;
        }
        ctx.drawImage(img, 0, 0, w, h);

        if (removeWhiteBg) {
          const imgData = ctx.getImageData(0, 0, w, h);
          const d = imgData.data;
          for (let i = 0; i < d.length; i += 4) {
            const lum = 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2];
            if (lum > 228) {
              d[i + 3] = 0;
            } else if (lum > 185) {
              const factor = (228 - lum) / 43;
              d[i + 3] = Math.round(d[i + 3] * factor);
            }
          }
          ctx.putImageData(imgData, 0, 0);
        }

        resolve({
          dataUrl: canvas.toDataURL('image/png'),
          width: w,
          height: h,
        });
      };
      img.src = reader.result as string;
    };
    reader.readAsDataURL(file);
  });
}

export function renderTypedSignatureToDataUrl(
  text: string,
  color: string,
  fontFamily = '"Amiri", "Merriweather", Georgia, serif'
): { dataUrl: string; width: number; height: number } {
  const scale = 2.5;
  const w = 360;
  const h = 110;
  const canvas = document.createElement('canvas');
  canvas.width = w * scale;
  canvas.height = h * scale;
  const ctx = canvas.getContext('2d')!;
  ctx.scale(scale, scale);

  ctx.fillStyle = color;
  ctx.font = `italic bold 36px ${fontFamily}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text.trim(), w / 2, h / 2 - 4, w - 24);

  // Subtle calligraphic flourish underline
  ctx.strokeStyle = color;
  ctx.globalAlpha = 0.72;
  ctx.lineWidth = 1.8;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(w * 0.22, h * 0.76);
  ctx.quadraticCurveTo(w * 0.5, h * 0.85, w * 0.78, h * 0.73);
  ctx.stroke();

  return {
    dataUrl: canvas.toDataURL('image/png'),
    width: w,
    height: h,
  };
}

export function renderOfficialStampToDataUrl(opts: {
  preset: OfficialStampPreset;
  shape: 'rect' | 'round';
  signerName: string;
  includeDate: boolean;
}): { dataUrl: string; width: number; height: number } {
  const scale = 3.0;
  const dateStr = new Date().toISOString().slice(0, 10);
  const { preset, shape, signerName, includeDate } = opts;

  if (shape === 'round') {
    const size = 160;
    const canvas = document.createElement('canvas');
    canvas.width = size * scale;
    canvas.height = size * scale;
    const ctx = canvas.getContext('2d')!;
    ctx.scale(scale, scale);

    const cx = size / 2;
    const cy = size / 2;

    ctx.strokeStyle = preset.color;
    ctx.fillStyle = preset.color;

    // Outer double ring
    ctx.lineWidth = 3.5;
    ctx.beginPath();
    ctx.arc(cx, cy, 72, 0, Math.PI * 2);
    ctx.stroke();

    ctx.lineWidth = 1.4;
    ctx.setLineDash([4, 3]);
    ctx.beginPath();
    ctx.arc(cx, cy, 65, 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);

    // Inner center banner
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(cx - 58, cy - 18);
    ctx.lineTo(cx + 58, cy - 18);
    ctx.moveTo(cx - 58, cy + 18);
    ctx.lineTo(cx + 58, cy + 18);
    ctx.stroke();

    // Arabic top title
    ctx.font = 'bold 14px "Cairo", "Tajawal", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(preset.arText, cx, cy - 36, 106);

    // English center stamp text
    ctx.font = 'bold 13.5px "Inter", system-ui, sans-serif';
    ctx.fillText(preset.enText, cx, cy, 112);

    // Signer & Date bottom
    const bottomLine = [signerName.trim(), includeDate ? dateStr : '']
      .filter(Boolean)
      .join(' • ');
    if (bottomLine) {
      ctx.font = '600 9.5px "Cairo", "JetBrains Mono", monospace';
      ctx.fillText(bottomLine, cx, cy + 35, 104);
    }

    return {
      dataUrl: canvas.toDataURL('image/png'),
      width: size,
      height: size,
    };
  }

  // Official Rectangular Double-Border Stamp
  const w = 230;
  const h = 92;
  const canvas = document.createElement('canvas');
  canvas.width = w * scale;
  canvas.height = h * scale;
  const ctx = canvas.getContext('2d')!;
  ctx.scale(scale, scale);

  ctx.strokeStyle = preset.color;
  ctx.fillStyle = preset.color;

  // Subtle translucent ink tint
  ctx.save();
  ctx.globalAlpha = 0.06;
  ctx.beginPath();
  ctx.roundRect(4, 4, w - 8, h - 8, 8);
  ctx.fill();
  ctx.restore();

  // Outer thick border + inner hairline border
  ctx.lineWidth = 3.2;
  ctx.beginPath();
  ctx.roundRect(4, 4, w - 8, h - 8, 8);
  ctx.stroke();

  ctx.lineWidth = 1.1;
  ctx.beginPath();
  ctx.roundRect(9, 9, w - 18, h - 18, 5);
  ctx.stroke();

  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';

  ctx.font = 'bold 16px "Cairo", "Tajawal", sans-serif';
  ctx.fillText(preset.arText, w / 2, 29, w - 30);

  ctx.font = '800 13px "Inter", system-ui, sans-serif';
  ctx.fillText(preset.enText, w / 2, 50, w - 30);

  const metaLine = [signerName.trim(), includeDate ? dateStr : '']
    .filter(Boolean)
    .join('  |  ');
  if (metaLine) {
    ctx.font = '600 10px "Cairo", "JetBrains Mono", monospace';
    ctx.globalAlpha = 0.88;
    ctx.fillText(metaLine, w / 2, 70, w - 30);
  }

  return {
    dataUrl: canvas.toDataURL('image/png'),
    width: w,
    height: h,
  };
}
