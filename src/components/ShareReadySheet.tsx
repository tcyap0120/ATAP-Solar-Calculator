import React, { useEffect, useMemo } from 'react';
import { Share2, Download, X } from 'lucide-react';
import { downloadBlob, shareFile } from '../utils/shareImage';

/**
 * "Image ready" popup for phones.
 *
 * Phones only open the share sheet straight from a tap, and rendering an image takes long enough
 * that the tap which started it has expired by the time it's done. This shows the finished image
 * with a Share / Save button, so the share runs from a fresh tap. Long-press on the image is the
 * fallback for saving to the gallery.
 */
export const ShareReadySheet: React.FC<{
  file: File;
  lang: 'en' | 'zh';
  title: string;
  text?: string;
  onClose: () => void;
}> = ({ file, lang, title, text, onClose }) => {
  const url = useMemo(() => URL.createObjectURL(file), [file]);
  useEffect(() => () => URL.revokeObjectURL(url), [url]);

  const share = async () => {
    const result = await shareFile(file, { title, text });
    if (result === 'shared') onClose();
    else if (result === 'unsupported' || result === 'blocked') downloadBlob(file, file.name);
  };

  return (
    <div className="fixed inset-0 z-[70] bg-black/70 flex items-center justify-center p-4" onClick={onClose}>
      <div
        className="bg-white rounded-2xl shadow-2xl w-full max-w-md max-h-[90vh] flex flex-col overflow-hidden"
        onClick={e => e.stopPropagation()}
      >
        <div className="flex items-center justify-between px-4 py-3 border-b border-slate-200">
          <span className="font-bold text-slate-800 text-sm">
            {lang === 'zh' ? '图片已准备好' : 'Image ready'}
          </span>
          <button onClick={onClose} className="text-slate-400 hover:text-slate-700">
            <X size={18} />
          </button>
        </div>
        <div className="overflow-auto bg-slate-100 p-3">
          <img src={url} alt={title} className="w-full h-auto rounded-lg shadow" />
        </div>
        <p className="px-4 pt-3 text-xs text-slate-500">
          {lang === 'zh'
            ? '点击“分享 / 保存”，然后选择 WhatsApp 或“存储图像”。也可以长按图片保存。'
            : 'Tap Share / Save, then pick WhatsApp or "Save Image". You can also long-press the image to save it.'}
        </p>
        <div className="flex gap-2 p-4">
          <button
            onClick={share}
            className="flex-1 flex items-center justify-center gap-2 px-4 py-2.5 bg-green-600 hover:bg-green-700 text-white rounded-lg text-sm font-bold"
          >
            <Share2 size={16} />
            {lang === 'zh' ? '分享 / 保存' : 'Share / Save'}
          </button>
          <button
            onClick={() => downloadBlob(file, file.name)}
            className="flex items-center justify-center gap-2 px-4 py-2.5 bg-blue-600 hover:bg-blue-700 text-white rounded-lg text-sm font-bold"
          >
            <Download size={16} />
            {lang === 'zh' ? '下载' : 'Download'}
          </button>
        </div>
      </div>
    </div>
  );
};
