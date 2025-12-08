import {
  Injectable,
  NotFoundException,
  ConflictException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { Branch } from './entities/branch.entity';
import { CreateBranchDto } from './dto/create-branch.dto';
import { UpdateBranchDto } from './dto/update-branch.dto';
import { RoleNames } from '@/common/constants/roles.constants'; // Не забудьте импортировать RoleNames

@Injectable()
export class BranchesService {
  constructor(
    @InjectRepository(Branch)
    private branchesRepository: Repository<Branch>,
  ) {}

  async create(createBranchDto: CreateBranchDto): Promise<Branch> {
    const existingBranch = await this.branchesRepository.findOneBy({
      name: createBranchDto.name,
    });

    if (existingBranch) {
      throw new ConflictException(
        `Филиал с названием "${createBranchDto.name}" уже существует.`,
      );
    }

    const newBranch = this.branchesRepository.create(createBranchDto);
    return this.branchesRepository.save(newBranch);
  }

  async findAll(currentUser?: any): Promise<Branch[]> {
    console.log('Current User', currentUser);

    if (currentUser && currentUser.roleName === RoleNames.FILIAL) {
      if (!currentUser.departmentName) {
        return [];
      }

      return this.branchesRepository.find({
        where: { name: currentUser.departmentName },
      });
    }

    return this.branchesRepository.find();
  }

  async findOne(id: number): Promise<Branch> {
    const branch = await this.branchesRepository.findOneBy({ id });
    if (!branch) {
      throw new NotFoundException(`Филиал с ID ${id} не найден.`);
    }
    return branch;
  }

  async update(id: number, updateBranchDto: UpdateBranchDto): Promise<Branch> {
    const branch = await this.findOne(id);

    if (updateBranchDto.name && updateBranchDto.name !== branch.name) {
      const existing = await this.branchesRepository.findOneBy({
        name: updateBranchDto.name,
      });
      if (existing) {
        throw new ConflictException(
          `Филиал с названием "${updateBranchDto.name}" уже существует.`,
        );
      }
    }

    this.branchesRepository.merge(branch, updateBranchDto);
    return this.branchesRepository.save(branch);
  }

  async remove(id: number): Promise<void> {
    await this.findOne(id);
    const result = await this.branchesRepository.delete(id);
    if (result.affected === 0) {
      throw new NotFoundException(`Филиал с ID ${id} не найден.`);
    }
  }
}
