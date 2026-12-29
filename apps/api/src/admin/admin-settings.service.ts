import { Injectable, NotFoundException } from '@nestjs/common';
import { ForbiddenException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service.js';
import { AuditService } from '../common/audit/audit.service.js';
import { Role } from '../generated/prisma/enums.js';
import type { Prisma } from '../generated/prisma/client.js';
import {
  SETTINGS,
  PUBLIC_SETTING_KEYS,
  validateSettingValue,
  type SettingDefinition,
  type SettingValue,
} from './settings-registry.js';
import type { UpdateSettingDto } from './dto/admin.dto.js';

export interface SettingView {
  key: string;
  value: SettingValue;
  defaultValue: SettingValue;
  isDefault: boolean;
  type: SettingDefinition['type'];
  label: string;
  description: string;
  public: boolean;
  superadminOnly: boolean;
  updatedAt: Date | null;
  updatedBy: { id: string; name: string | null; email: string | null } | null;
}

/** In-memory snapshot of the public settings, refreshed on every write. */
type PublicSnapshot = Record<string, SettingValue>;

@Injectable()
export class AdminSettingsService {
  /** Key → stored value, for rows that exist in the database. */
  private stored = new Map<string, { value: unknown; updatedAt: Date }>();
  private loaded = false;
  private publicSnapshot: PublicSnapshot | null = null;

  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  /* ------------------------------ reads ------------------------------ */

  private async load(): Promise<void> {
    if (this.loaded) return;
    const rows = await this.prisma.systemSetting.findMany({
      select: { key: true, value: true, updatedAt: true },
    });
    this.stored = new Map(
      rows.map((row) => [row.key, { value: row.value, updatedAt: row.updatedAt }]),
    );
    this.loaded = true;
    this.publicSnapshot = null;
  }

  /** Invalidates the cache — called by other instances through DB writes only in tests. */
  invalidate(): void {
    this.loaded = false;
    this.publicSnapshot = null;
  }

  private valueOf(definition: SettingDefinition): SettingValue {
    const row = this.stored.get(definition.key);
    if (!row) return definition.default;
    try {
      return validateSettingValue(definition, row.value);
    } catch {
      return definition.default;
    }
  }

  async get<T extends SettingValue = SettingValue>(key: string): Promise<T> {
    const definition = SETTINGS[key];
    if (!definition) throw new NotFoundException('تنظیمات پیدا نشد.');
    await this.load();
    return this.valueOf(definition) as T;
  }

  async list(): Promise<SettingView[]> {
    await this.load();
    const rows = await this.prisma.systemSetting.findMany({
      include: {
        updatedBy: { select: { id: true, firstName: true, lastName: true, email: true } },
      },
    });
    const byKey = new Map(rows.map((row) => [row.key, row]));
    return Object.values(SETTINGS).map((definition) => {
      const row = byKey.get(definition.key);
      const value = this.valueOf(definition);
      return {
        key: definition.key,
        value,
        defaultValue: definition.default,
        isDefault: value === definition.default,
        type: definition.type,
        label: definition.label,
        description: definition.description,
        public: definition.public,
        superadminOnly: Boolean(definition.superadminOnly),
        updatedAt: row?.updatedAt ?? null,
        updatedBy: row?.updatedBy
          ? {
              id: row.updatedBy.id,
              name: [row.updatedBy.firstName, row.updatedBy.lastName].filter(Boolean).join(' ') || null,
              email: row.updatedBy.email,
            }
          : null,
      };
    });
  }

  /**
   * Public website settings. Served from an in-process snapshot after the
   * first read so the public pages never hit the database per request.
   */
  async publicSettings(): Promise<Record<string, SettingValue>> {
    await this.load();
    if (!this.publicSnapshot) {
      const snapshot: PublicSnapshot = {};
      for (const key of PUBLIC_SETTING_KEYS) snapshot[key] = this.valueOf(SETTINGS[key]);
      this.publicSnapshot = snapshot;
    }
    return { ...this.publicSnapshot };
  }

  /* ------------------------------ writes ------------------------------ */

  async set(
    key: string,
    dto: UpdateSettingDto,
    actor: { id: string; role: Role },
  ): Promise<SettingView> {
    const definition = SETTINGS[key];
    if (!definition) throw new NotFoundException('تنظیمات پیدا نشد.');
    if (definition.superadminOnly && actor.role !== Role.SUPERADMIN) {
      throw new ForbiddenException('این تنظیمات فقط توسط سوپرادمین قابل تغییر است.');
    }
    const value = validateSettingValue(definition, dto.value);

    await this.prisma.systemSetting.upsert({
      where: { key },
      create: {
        key,
        value: value as unknown as Prisma.InputJsonValue,
        updatedById: actor.id,
      },
      update: {
        value: value as unknown as Prisma.InputJsonValue,
        updatedById: actor.id,
      },
    });
    this.stored.set(key, { value, updatedAt: new Date() });
    this.publicSnapshot = null;

    await this.audit.record('settings.updated', {
      userId: actor.id,
      entityType: 'system_setting',
      entityId: key,
      metadata: { key, ...(dto.note ? { note: dto.note.slice(0, 500) } : {}) },
    });
    const all = await this.list();
    return all.find((setting) => setting.key === key)!;
  }

  async reset(key: string, actor: { id: string; role: Role }): Promise<SettingView> {
    const definition = SETTINGS[key];
    if (!definition) throw new NotFoundException('تنظیمات پیدا نشد.');
    if (definition.superadminOnly && actor.role !== Role.SUPERADMIN) {
      throw new ForbiddenException('این تنظیمات فقط توسط سوپرادمین قابل تغییر است.');
    }
    await this.prisma.systemSetting.deleteMany({ where: { key } });
    this.stored.delete(key);
    this.publicSnapshot = null;
    await this.audit.record('settings.reset', {
      userId: actor.id,
      entityType: 'system_setting',
      entityId: key,
    });
    const all = await this.list();
    return all.find((setting) => setting.key === key)!;
  }
}
