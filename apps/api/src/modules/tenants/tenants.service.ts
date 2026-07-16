import { Injectable, NotFoundException, ConflictException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { Tenant } from '../../entities';

@Injectable()
export class TenantsService {
  constructor(
    @InjectRepository(Tenant)
    private readonly tenantRepo: Repository<Tenant>,
  ) {}

  async create(name: string, slug: string): Promise<Tenant> {
    const existing = await this.tenantRepo.findOne({
      where: [
        { slug },
        { name }
      ]
    });
    if (existing) {
      if (existing.slug === slug) {
        throw new ConflictException(`Tenant with slug "${slug}" already exists`);
      }
      throw new ConflictException(`Tenant with name "${name}" already exists`);
    }
    const tenant = this.tenantRepo.create({ name, slug });
    return this.tenantRepo.save(tenant);
  }

  async findAll(): Promise<Tenant[]> {
    return this.tenantRepo.find({ order: { createdAt: 'DESC' } });
  }

  async findOne(id: string): Promise<Tenant> {
    const tenant = await this.tenantRepo.findOne({ where: { id } });
    if (!tenant) throw new NotFoundException(`Tenant ${id} not found`);
    return tenant;
  }
}
