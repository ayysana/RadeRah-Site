import { describe, expect, it, vi } from 'vitest';
import { ArticleZipService } from './article-zip.service.js';
import type { ArticlesService } from './articles.service.js';

function zip(entries: Record<string, Buffer | string>): Buffer {
  const local: Buffer[] = [];
  const central: Buffer[] = [];
  let offset = 0;
  for (const [name, value] of Object.entries(entries)) {
    const filename = Buffer.from(name);
    const data = Buffer.from(value);
    const header = Buffer.alloc(30);
    header.writeUInt32LE(0x04034b50, 0);
    header.writeUInt16LE(20, 4);
    header.writeUInt32LE(data.length, 18);
    header.writeUInt32LE(data.length, 22);
    header.writeUInt16LE(filename.length, 26);
    const directory = Buffer.alloc(46);
    directory.writeUInt32LE(0x02014b50, 0);
    directory.writeUInt16LE(20, 4);
    directory.writeUInt16LE(20, 6);
    directory.writeUInt32LE(data.length, 20);
    directory.writeUInt32LE(data.length, 24);
    directory.writeUInt16LE(filename.length, 28);
    directory.writeUInt32LE(offset, 42);
    local.push(header, filename, data);
    central.push(directory, filename);
    offset += header.length + filename.length + data.length;
  }
  const directory = Buffer.concat(central);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(central.length / 2, 8);
  end.writeUInt16LE(central.length / 2, 10);
  end.writeUInt32LE(directory.length, 12);
  end.writeUInt32LE(offset, 16);
  return Buffer.concat([...local, directory, end]);
}

describe('article ZIP import', () => {
  it('imports a nested article as a draft with stored images', async () => {
    const uploadImage = vi.fn().mockResolvedValue({ url: '/api/v1/content/image?key=cover' });
    const adminCreate = vi.fn().mockResolvedValue({ id: 'article' });
    const service = new ArticleZipService({ uploadImage, adminCreate } as unknown as ArticlesService);
    const buffer = zip({
      'sample/metadata.json': JSON.stringify({ title: 'Title', slug: 'title', cover: 'cover.webp' }),
      'sample/index.html': '<article><header>Header</header><h1>Title</h1><p>Body</p><img src="cover.webp"><script>alert(1)</script></article>',
      'sample/cover.webp': 'image',
    });
    const result = await service.import({ originalname: 'sample.zip', mimetype: 'application/zip', size: buffer.length, buffer }, 'admin');
    expect(uploadImage).toHaveBeenCalledTimes(1);
    expect(adminCreate).toHaveBeenCalledWith(expect.objectContaining({ title: 'Title', coverImageUrl: '/api/v1/content/image?key=cover', content: expect.stringContaining('/api/v1/content/image?key=cover') }), 'admin');
    expect(adminCreate.mock.calls[0][0].content).not.toContain('<h1>');
    expect(result.warnings).toHaveLength(1);
  });

  it('rejects archives without metadata', async () => {
    const service = new ArticleZipService({} as ArticlesService);
    const buffer = zip({ 'index.html': '<article>Body</article>' });
    await expect(service.import({ originalname: 'bad.zip', mimetype: 'application/zip', size: buffer.length, buffer }, 'admin')).rejects.toThrow();
  });

  it('converts a local SVG illustration to a PNG image', async () => {
    const uploadImage = vi.fn().mockResolvedValue({ url: '/api/v1/content/image?key=diagram' });
    const adminCreate = vi.fn().mockResolvedValue({ id: 'article' });
    const service = new ArticleZipService({ uploadImage, adminCreate } as unknown as ArticlesService);
    const buffer = zip({
      'metadata.json': JSON.stringify({ title: 'Diagram' }),
      'index.html': '<article><p>Body</p><figure><img src="diagram.svg"></figure></article>',
      'diagram.svg': '<svg xmlns="http://www.w3.org/2000/svg" width="10" height="10"><rect width="10" height="10" fill="red"/></svg>',
    });
    await service.import({ originalname: 'article.zip', mimetype: 'application/zip', size: buffer.length, buffer }, 'admin');
    const uploaded = uploadImage.mock.calls[0][0];
    expect(uploaded.originalname).toBe('diagram.png');
    expect(uploaded.mimetype).toBe('image/png');
    expect(uploaded.buffer.subarray(0, 8)).toEqual(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]));
    expect(adminCreate.mock.calls[0][0].content).toContain('/api/v1/content/image?key=diagram');
  });

  it('rejects SVGs that refer to external resources', async () => {
    const service = new ArticleZipService({} as ArticlesService);
    const buffer = zip({
      'metadata.json': JSON.stringify({ title: 'Diagram' }),
      'index.html': '<article><img src="diagram.svg"></article>',
      'diagram.svg': '<svg xmlns="http://www.w3.org/2000/svg"><image href="https://example.com/image.png"/></svg>',
    });
    await expect(service.import({ originalname: 'article.zip', mimetype: 'application/zip', size: buffer.length, buffer }, 'admin')).rejects.toThrow();
  });

  it('replaces content on the selected article without changing its status or URL', async () => {
    const adminGet = vi.fn().mockResolvedValue({ id: 'article' });
    const adminUpdate = vi.fn().mockResolvedValue({ id: 'article' });
    const service = new ArticleZipService({ adminGet, adminUpdate } as unknown as ArticlesService);
    const buffer = zip({
      'metadata.json': JSON.stringify({ title: 'Updated', slug: 'different-slug' }),
      'index.html': '<article><p>Updated body</p></article>',
    });
    await service.import({ originalname: 'article.zip', mimetype: 'application/zip', size: buffer.length, buffer }, 'admin', 'article');
    expect(adminGet).toHaveBeenCalledWith('article');
    expect(adminUpdate).toHaveBeenCalledWith('article', expect.objectContaining({ title: 'Updated', content: '<p>Updated body</p>' }), 'admin');
    expect(adminUpdate.mock.calls[0][1]).not.toHaveProperty('slug');
    expect(adminUpdate.mock.calls[0][1]).not.toHaveProperty('status');
  });
});
