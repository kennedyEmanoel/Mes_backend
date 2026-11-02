import {
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { normalizeText } from '../common/utils/text.util';
import { cardsImpact } from '../common/utils/impact.util';
import { productLabel } from '../common/utils/labels.util';
import { IncludeInactiveQueryDto } from '../common/dto/include-inactive-query.dto';
import { CreateProductDto } from './dto/create-product.dto';
import { UpdateProductDto } from './dto/update-product.dto';

const omit = { normalizedName: true, normalizedVersion: true } as const;

@Injectable()
export class ProductsService {
  constructor(private readonly prisma: PrismaService) {}

  async create(createProductDto: CreateProductDto) {
    const { sku, commercial_name, version, description } = createProductDto;
    await this.ensureAvailable(commercial_name, version ?? null);
    return this.prisma.product.create({
      data: {
        sku,
        commercialName: commercial_name,
        version: version ?? null,
        description: description ?? null,
        normalizedName: normalizeText(commercial_name),
        normalizedVersion: normalizeText(version ?? ''),
      },
      omit,
    });
  }

  findAll(query: IncludeInactiveQueryDto) {
    return this.prisma.product.findMany({
      where: query.include_inactive ? {} : { active: true },
      orderBy: [
        { commercialName: 'asc' },
        { version: { sort: 'asc', nulls: 'first' } },
      ],
      omit,
    });
  }

  async findOne(id: number) {
    const product = await this.prisma.product.findUnique({
      where: { id },
      omit,
    });
    if (!product) {
      throw new NotFoundException('Produto não encontrado.');
    }
    return product;
  }

  async update(id: number, updateProductDto: UpdateProductDto) {
    const product = await this.findOne(id);
    const { sku, commercial_name, version, description } = updateProductDto;
    const commercialName = commercial_name ?? product.commercialName;
    const nextVersion = version === undefined ? product.version : version;
    await this.ensureAvailable(commercialName, nextVersion, id);
    return this.prisma.product.update({
      where: { id },
      data: {
        sku: sku ?? undefined,
        commercialName,
        version: nextVersion,
        description,
        normalizedName: normalizeText(commercialName),
        normalizedVersion: normalizeText(nextVersion ?? ''),
      },
      omit,
    });
  }

  async setActive(id: number, active: boolean) {
    await this.findOne(id);
    return this.prisma.product.update({
      where: { id },
      data: { active },
      omit,
    });
  }

  async impact(id: number) {
    await this.findOne(id);
    return cardsImpact(this.prisma, { productId: id });
  }

  async remove(id: number) {
    const product = await this.findOne(id);
    const orders = await this.prisma.productionOrder.count({
      where: { productId: id },
    });
    if (orders > 0) {
      throw new ConflictException(
        `O produto "${productLabel(product.commercialName, product.version)}" está em ${orders} ${orders === 1 ? 'ordem' : 'ordens'} de produção e não pode ser excluído. Prefira desativá-lo.`,
      );
    }
    const [, deleted] = await this.prisma.$transaction([
      this.prisma.productionCard.deleteMany({ where: { productId: id } }),
      this.prisma.product.delete({ where: { id }, omit }),
    ]);
    return deleted;
  }

  private async ensureAvailable(
    commercialName: string,
    version: string | null,
    ignoreId?: number,
  ) {
    const existing = await this.prisma.product.findUnique({
      where: {
        normalizedName_normalizedVersion: {
          normalizedName: normalizeText(commercialName),
          normalizedVersion: normalizeText(version ?? ''),
        },
      },
    });
    if (existing && existing.id !== ignoreId) {
      throw new ConflictException(
        `Já existe o produto "${productLabel(existing.commercialName, existing.version)}"${existing.active ? '' : ' (inativo — basta reativá-lo)'}.`,
      );
    }
  }
}
