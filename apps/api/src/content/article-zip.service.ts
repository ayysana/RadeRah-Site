import { BadRequestException, Injectable } from '@nestjs/common';
import { posix } from 'node:path';
import { parse, serialize, type DefaultTreeAdapterMap } from 'parse5';
import * as yauzl from 'yauzl';
import sharp from 'sharp';
import type { UploadedFileLike } from '../common/file-signature.js';
import { ArticlesService } from './articles.service.js';

type Node = DefaultTreeAdapterMap['node'];
type Element = DefaultTreeAdapterMap['element'];
const MAX_TOTAL = 40 * 1024 * 1024;
const MAX_FILE = 20 * 1024 * 1024;

function children(node: Node): Node[] {
  return 'childNodes' in node ? node.childNodes : [];
}

function find(node: Node, tag: string): Element | undefined {
  if ('tagName' in node && node.tagName === tag) return node;
  for (const child of children(node)) {
    const found = find(child, tag);
    if (found) return found;
  }
}

async function readZip(buffer: Buffer): Promise<Map<string, Buffer>> {
  return new Promise((resolve, reject) => {
    yauzl.fromBuffer(buffer, { lazyEntries: true, validateEntrySizes: true }, (error, zip) => {
      if (error || !zip) return reject(new BadRequestException('فایل ZIP معتبر نیست.'));
      const files = new Map<string, Buffer>();
      let total = 0;
      let count = 0;
      const fail = () => { zip.close(); reject(new BadRequestException('محتوای ZIP نامعتبر یا بیش از حد بزرگ است.')); };
      zip.on('error', fail);
      zip.on('end', () => resolve(files));
      zip.on('entry', (entry: yauzl.Entry) => {
        const name = entry.fileName;
        if (++count > 100 || name.includes('\\') || name.startsWith('/') || name.split('/').includes('..') || files.has(name)) return fail();
        if (/\/$/.test(name)) { zip.readEntry(); return; }
        total += entry.uncompressedSize;
        if (entry.uncompressedSize > MAX_FILE || total > MAX_TOTAL || (entry.generalPurposeBitFlag & 1)) return fail();
        zip.openReadStream(entry, (streamError, stream) => {
          if (streamError || !stream) return fail();
          const chunks: Buffer[] = [];
          let size = 0;
          stream.on('data', (chunk: Buffer) => { size += chunk.length; if (size > entry.uncompressedSize || size > MAX_FILE) { stream.destroy(); fail(); } else chunks.push(chunk); });
          stream.on('error', fail);
          stream.on('end', () => { files.set(name, Buffer.concat(chunks)); zip.readEntry(); });
        });
      });
      zip.readEntry();
    });
  });
}

@Injectable()
export class ArticleZipService {
  constructor(private readonly articles: ArticlesService) {}

  async import(file: UploadedFileLike, actorId: string, articleId?: string) {
    if (!file?.buffer || !file.originalname.toLowerCase().endsWith('.zip')) throw new BadRequestException('یک فایل ZIP انتخاب کنید.');
    if (articleId) await this.articles.adminGet(articleId);
    const files = await readZip(file.buffer);
    const metadataPaths = [...files.keys()].filter((name) => name === 'metadata.json' || name.endsWith('/metadata.json'));
    if (metadataPaths.length !== 1) throw new BadRequestException('ZIP باید دقیقاً یک فایل metadata.json داشته باشد.');
    const metadataPath = metadataPaths[0];
    const root = posix.dirname(metadataPath) === '.' ? '' : `${posix.dirname(metadataPath)}/`;
    let metadata: Record<string, unknown>;
    try { metadata = JSON.parse(files.get(metadataPath)!.toString('utf8')); } catch { throw new BadRequestException('metadata.json معتبر نیست.'); }
    if (!metadata || typeof metadata !== 'object' || typeof metadata.title !== 'string' || !metadata.title.trim() || metadata.title.length > 250) throw new BadRequestException('عنوان مقاله معتبر نیست.');
    if ((metadata.slug !== undefined && (typeof metadata.slug !== 'string' || metadata.slug.length > 200)) ||
        (metadata.description !== undefined && (typeof metadata.description !== 'string' || metadata.description.length > 400))) {
      throw new BadRequestException('اطلاعات مقاله معتبر نیست.');
    }
    const assetPath = (value: string) => {
      const path = posix.normalize(`${root}${value}`);
      if (value.startsWith('/') || value.includes('\\') || !path.startsWith(root) || path.split('/').includes('..')) throw new BadRequestException('مسیر فایل مقاله معتبر نیست.');
      return path;
    };
    const htmlName = typeof metadata.file === 'string' ? metadata.file : 'index.html';
    const html = files.get(assetPath(htmlName));
    if (!html || html.length > 2 * 1024 * 1024) throw new BadRequestException('فایل HTML مقاله پیدا نشد یا بیش از حد بزرگ است.');
    const doc = parse(html.toString('utf8'));
    const article = find(doc, 'article');
    if (!article) throw new BadRequestException('فایل HTML باید شامل تگ article باشد.');
    article.childNodes = article.childNodes.filter((node) => !('tagName' in node && ['header', 'h1', 'aside'].includes(node.tagName)));
    if (!serialize(article).trim() || serialize(article).length > 200_000) throw new BadRequestException('متن مقاله خالی یا بیش از حد بزرگ است.');
    const images: Element[] = [];
    const collect = (node: Node) => { if ('tagName' in node && node.tagName === 'img') images.push(node); for (const child of children(node)) collect(child); };
    collect(article);
    const uploaded = new Map<string, string>();
    const warnings: string[] = [];
    const upload = async (name: string) => {
      const path = assetPath(name);
      const previous = uploaded.get(path);
      if (previous) return previous;
      let data = files.get(path);
      const ext = posix.extname(path).toLowerCase();
      let mime = ext === '.png' ? 'image/png' : ext === '.webp' ? 'image/webp' : ['.jpg', '.jpeg'].includes(ext) ? 'image/jpeg' : '';
      let originalname = posix.basename(path);
      if (data && ext === '.svg') {
        const svg = data.toString('utf8');
        if (data.length > 1024 * 1024 || /<!|<\?xml-stylesheet|\b(?:href|src)\s*=|url\s*\(|<(?:image|use|script|style|foreignObject)\b/i.test(svg)) {
          throw new BadRequestException('تصویر SVG شامل محتوای پشتیبانی‌نشده است.');
        }
        try {
          data = await sharp(data, { limitInputPixels: 16_000_000 }).timeout({ seconds: 5 }).png().toBuffer();
        } catch {
          throw new BadRequestException('تبدیل تصویر SVG ناموفق بود.');
        }
        mime = 'image/png';
        originalname = `${posix.basename(path, ext)}.png`;
      }
      if (!data || !mime) throw new BadRequestException(`تصویر پشتیبانی نمی‌شود یا پیدا نشد: ${name}`);
      const result = await this.articles.uploadImage({ originalname, mimetype: mime, size: data.length, buffer: data }, actorId);
      uploaded.set(path, result.url);
      return result.url;
    };
    for (const image of images) {
      const src = image.attrs.find((attr) => attr.name === 'src');
      if (!src || /^(https?:|\/)/i.test(src.value)) continue;
      src.value = await upload(src.value);
    }
    const cover = typeof metadata.cover === 'string' ? await upload(metadata.cover) : undefined;
    const data = { title: metadata.title, excerpt: typeof metadata.description === 'string' ? metadata.description : undefined, seoDescription: typeof metadata.description === 'string' ? metadata.description : undefined, coverImageUrl: cover, content: serialize(article) };
    const result = articleId
      ? await this.articles.adminUpdate(articleId, data, actorId)
      : await this.articles.adminCreate({ ...data, slug: typeof metadata.slug === 'string' ? metadata.slug : undefined }, actorId);
    warnings.push('اسکریپت‌ها و ابزارهای تعاملی وارد نمی‌شوند.');
    return { article: result, warnings };
  }
}
