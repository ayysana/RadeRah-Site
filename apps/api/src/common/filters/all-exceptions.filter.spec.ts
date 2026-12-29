import {
  BadRequestException,
  Logger,
  NotFoundException,
  type ArgumentsHost,
} from '@nestjs/common';
import { AllExceptionsFilter } from './all-exceptions.filter.js';

interface FakeResponse {
  statusCode: number;
  body: unknown;
  status: (code: number) => FakeResponse;
  json: (body: unknown) => FakeResponse;
}

function makeHost(url = '/api/v1/courses'): {
  host: ArgumentsHost;
  res: FakeResponse;
} {
  const res: FakeResponse = {
    statusCode: 200,
    body: undefined,
    status(code) {
      res.statusCode = code;
      return res;
    },
    json(body) {
      res.body = body;
      return res;
    },
  };
  const request = { method: 'GET', originalUrl: url, url };
  const host = {
    switchToHttp: () => ({
      getResponse: () => res,
      getRequest: () => request,
    }),
  } as unknown as ArgumentsHost;
  return { host, res };
}

describe('AllExceptionsFilter', () => {
  const filter = new AllExceptionsFilter();

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('preserves HttpException status and structured body', () => {
    const { host, res } = makeHost();
    filter.catch(new BadRequestException('bad input'), host);
    expect(res.statusCode).toBe(400);
    expect((res.body as { message: string }).message).toBe('bad input');
  });

  it('preserves extra fields on HttpException bodies', () => {
    const { host, res } = makeHost();
    filter.catch(
      new NotFoundException({ message: 'nope', mfaRequired: true }),
      host,
    );
    expect(res.statusCode).toBe(404);
    expect((res.body as { mfaRequired: boolean }).mfaRequired).toBe(true);
  });

  it('maps a body-parser JSON syntax error to 400', () => {
    const { host, res } = makeHost();
    const err = Object.assign(new SyntaxError('Unexpected token'), {
      status: 400,
      type: 'entity.parse.failed',
    });
    filter.catch(err, host);
    expect(res.statusCode).toBe(400);
    expect((res.body as { message: string }).message).toContain('معتبر نیست');
  });

  it('maps an oversized payload to 413', () => {
    const { host, res } = makeHost();
    filter.catch({ type: 'entity.too.large', status: 413 }, host);
    expect(res.statusCode).toBe(413);
  });

  it('maps Nest-wrapped body-parser errors to Persian messages', () => {
    const parseCause = Object.assign(new SyntaxError('Unexpected end of JSON input'), {
      status: 400,
      type: 'entity.parse.failed',
    });
    const { host, res } = makeHost();
    filter.catch(
      new BadRequestException('Unexpected end of JSON input', { cause: parseCause }),
      host,
    );
    expect(res.statusCode).toBe(400);
    expect((res.body as { message: string }).message).toContain('معتبر نیست');

    const tooLarge = Object.assign(new Error('request entity too large'), {
      status: 413,
      type: 'entity.too.large',
    });
    const second = makeHost();
    filter.catch(
      new BadRequestException('request entity too large', { cause: tooLarge }),
      second.host,
    );
    expect(second.res.statusCode).toBe(413);
    expect((second.res.body as { message: string }).message).toContain('حجم درخواست');
  });

  it('maps Prisma unique violations to 409', () => {
    const { host, res } = makeHost();
    filter.catch({ code: 'P2002', name: 'PrismaClientKnownRequestError' }, host);
    expect(res.statusCode).toBe(409);
  });

  it('maps Prisma not-found errors to 404', () => {
    const { host, res } = makeHost();
    filter.catch({ code: 'P2025', name: 'PrismaClientKnownRequestError' }, host);
    expect(res.statusCode).toBe(404);
  });

  it('hides internal details for unknown errors and logs redacted', () => {
    const logSpy = vi.spyOn(Logger.prototype, 'error').mockImplementation(() => {});
    const { host, res } = makeHost('/api/v1/auth/me');
    filter.catch(
      new Error('postgresql://user:supersecret@db:5432/raderah exploded'),
      host,
    );
    expect(res.statusCode).toBe(500);
    const body = res.body as { message: string };
    expect(body.message).toContain('خطای داخلی');
    expect(JSON.stringify(body)).not.toContain('supersecret');
    expect(logSpy).toHaveBeenCalledOnce();
    const logged = String(logSpy.mock.calls[0][0]);
    expect(logged).not.toContain('supersecret');
  });
});
