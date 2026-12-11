import { Router } from 'express';
import { Types } from 'mongoose';
import { config } from '../config.js';
import { FileModel } from '../models/File.js';
import { FileVersion } from '../models/FileVersion.js';
import { verifyContent } from '../services/tokens.js';

/**
 * Serves uploaded HTML. This runs on the API host (a different site from the
 * app), carries no session cookies, and forces a sandbox without
 * allow-same-origin, so scripts in the document get an opaque origin.
 */
export const SANDBOX_FLAGS =
  'allow-scripts allow-popups allow-popups-to-escape-sandbox allow-forms allow-modals allow-downloads';

function securityHeaders() {
  return {
    'Content-Security-Policy': `sandbox ${SANDBOX_FLAGS}; frame-ancestors ${config().appOrigin}`,
    'Referrer-Policy': 'no-referrer',
    'X-Content-Type-Options': 'nosniff',
    'Cache-Control': 'no-store',
    'Cross-Origin-Opener-Policy': 'same-origin',
  };
}

/**
 * In a sandbox without allow-same-origin, touching localStorage/sessionStorage
 * throws, which breaks many AI-generated pages. Replace them with in-memory
 * storage (data lives until the page is closed).
 */
const STORAGE_SHIM = `<script>(function(){function mk(){var d={};return{getItem:function(k){k=String(k);return Object.prototype.hasOwnProperty.call(d,k)?d[k]:null},setItem:function(k,v){d[String(k)]=String(v)},removeItem:function(k){delete d[String(k)]},clear:function(){d={}},key:function(i){return Object.keys(d)[i]||null},get length(){return Object.keys(d).length}}}['localStorage','sessionStorage'].forEach(function(n){try{window[n].length}catch(e){try{Object.defineProperty(window,n,{value:mk(),configurable:true})}catch(_){}}})})();</script>`;

export function injectShim(html: string) {
  const head = /<head(\s[^>]*)?>/i.exec(html);
  if (head) return html.slice(0, head.index + head[0].length) + STORAGE_SHIM + html.slice(head.index + head[0].length);
  // Keep <!doctype> first, otherwise the page falls into quirks mode.
  const doctype = /^\s*<!doctype[^>]*>/i.exec(html);
  if (doctype) return doctype[0] + STORAGE_SHIM + html.slice(doctype[0].length);
  return STORAGE_SHIM + html;
}

function deny(res: import('express').Response, status: number, message: string) {
  res
    .status(status)
    .set(securityHeaders())
    .type('html')
    .send(
      `<!doctype html><meta charset="utf-8"><body style="font-family:system-ui;padding:2rem;color:#555">${message}</body>`,
    );
}

export function contentRouter() {
  const r = Router();

  r.get('/:fileId', async (req, res) => {
    const token = typeof req.query.t === 'string' ? req.query.t : '';
    const payload = token ? verifyContent(token) : null;
    const { fileId } = req.params;
    if (!payload || payload.fid !== fileId || !Types.ObjectId.isValid(fileId)) {
      return deny(res, 401, 'Посилання застаріло. Оновіть сторінку документа.');
    }
    const file = await FileModel.findOne({ _id: fileId, deletedAt: null });
    if (!file) return deny(res, 404, 'Документ не знайдено.');
    const version = payload.ver
      ? await FileVersion.findOne({ fileId: file._id, number: payload.ver })
      : await FileVersion.findById(file.currentVersionId);
    if (!version) return deny(res, 404, 'Версію не знайдено.');
    res.status(200).set(securityHeaders()).type('html').send(injectShim(version.html));
  });

  return r;
}
