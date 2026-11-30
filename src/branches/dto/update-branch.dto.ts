import { CreateBranchDto } from './create-branch.dto';

/** Filial só tem nome: renomear exige o nome novo. */
export class UpdateBranchDto extends CreateBranchDto {}
