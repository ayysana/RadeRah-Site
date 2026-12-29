import {
  Controller,
  Get,
  HttpCode,
  NotFoundException,
  Param,
  Post,
  Query,
  Res,
  UseGuards,
} from '@nestjs/common';
import type { Response } from 'express';
import { createReadStream } from 'node:fs';
import {
  CurrentUser,
  type CurrentUser as CurrentUserType,
} from '../common/decorators/current-user.decorator.js';
import { OptionalSessionGuard } from '../common/security/optional-session.guard.js';
import { FilesService } from './files.service.js';
import { QueryFilesDto } from './dto/content.dto.js';

@Controller({ path: 'files', version: '1' })
@UseGuards(OptionalSessionGuard)
export class FilesController {
  constructor(private readonly files: FilesService) {}

  @Get()
  list(@Query() query: QueryFilesDto, @CurrentUser() user?: CurrentUserType) {
    return this.files.listPublic(query, user?.id);
  }

  /**
   * Serves a local-driver file for a valid, unexpired signed link. Defined
   * before `:id` so the literal path wins the route match.
   */
  @Get('local-download')
  async localDownload(
    @Query('key') key: string,
    @Query('expires') expires: string,
    @Query('sig') sig: string,
    @Res() res: Response,
  ): Promise<void> {
    const resolved = await this.files.resolveLocalDownload(
      key ?? '',
      Number(expires),
      sig ?? '',
    );
    res.setHeader('Content-Type', resolved.mimeType);
    res.setHeader(
      'Content-Disposition',
      `attachment; filename*=UTF-8''${encodeURIComponent(resolved.originalName)}`,
    );
    res.setHeader('Cache-Control', 'private, no-store');
    res.setHeader('X-Content-Type-Options', 'nosniff');

    await new Promise<void>((resolve, reject) => {
      const stream = createReadStream(resolved.filePath);
      stream.on('error', () => {
        if (!res.headersSent) res.status(404);
        reject(new NotFoundException('File not found.'));
      });
      stream.on('end', () => resolve());
      stream.pipe(res);
    }).catch(() => {
      if (!res.headersSent) res.status(404).end();
    });
  }

  @Get(':id')
  detail(
    @Param('id') id: string,
    @CurrentUser() user?: CurrentUserType,
  ) {
    return this.files.getPublic(id, user?.id);
  }

  @Post(':id/download-link')
  @HttpCode(200)
  downloadLink(
    @Param('id') id: string,
    @CurrentUser() user?: CurrentUserType,
  ) {
    return this.files.createDownloadLink(id, user?.id);
  }
}
