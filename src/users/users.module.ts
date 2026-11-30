import { Module } from '@nestjs/common';
import { OperatorsModule } from '../operators/operators.module';
import { UsersService } from './users.service';
import { UsersController } from './users.controller';

@Module({
  imports: [OperatorsModule],
  controllers: [UsersController],
  providers: [UsersService],
})
export class UsersModule {}
